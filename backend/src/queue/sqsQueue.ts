import {
  CreateQueueCommand,
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SendMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import type { DispatchEvent, EventHandler, Queue } from './queue.js';

type SqsOptions = { region: string; endpoint?: string; queueName: string };

/**
 * Amazon SQS (LocalStack locally). Messages survive restarts and reach a consumer running
 * in another process. Delivery is at-least-once: a message is deleted only after the handler
 * succeeds, so a crash or error means it is delivered again, and handlers should cope
 * with duplicates.
 */
export class SqsQueue implements Queue {
  private readonly client: SQSClient;
  private queueUrl?: Promise<string>;

  constructor(private readonly options: SqsOptions) {
    this.client = new SQSClient({
      region: options.region,
      ...(options.endpoint && {
        endpoint: options.endpoint,
        // LocalStack accepts any credentials. On real AWS, leave endpoint empty and the SDK
        // uses the normal credential chain (env vars, IAM role, ...).
        credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
      }),
    });
  }

  async publish(event: DispatchEvent): Promise<void> {
    await this.client.send(
      new SendMessageCommand({ QueueUrl: await this.getQueueUrl(), MessageBody: JSON.stringify(event) }),
    );
  }

  subscribe(handler: EventHandler): () => Promise<void> {
    const abort = new AbortController();
    const loop = this.pollLoop(handler, abort.signal);
    return async () => {
      abort.abort();
      await loop;
    };
  }

  private async pollLoop(handler: EventHandler, signal: AbortSignal): Promise<void> {
    const queueUrl = await this.getQueueUrl();
    while (!signal.aborted) {
      try {
        // Long polling: waits up to 20 s for messages instead of busy-looping on empty replies.
        const { Messages = [] } = await this.client.send(
          new ReceiveMessageCommand({ QueueUrl: queueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 20 }),
          { abortSignal: signal },
        );
        for (const message of Messages) {
          try {
            await handler(JSON.parse(message.Body ?? '') as DispatchEvent);
            // Delete only after success. If we crash before this line, SQS redelivers.
            await this.client.send(
              new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: message.ReceiptHandle }),
            );
          } catch (err) {
            // Not deleted: becomes visible again after the visibility timeout and is retried.
            console.error(`[queue] message ${message.MessageId} failed, will be retried:`, err);
          }
        }
      } catch (err) {
        if (signal.aborted) return; // stop() was called while we were waiting
        console.error('[queue] receive failed, retrying in 2 s:', err);
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }

  // CreateQueue returns the URL of an existing queue with the same name, so this is safe
  // to call on every start. On real AWS the queue would be created by infrastructure code.
  private getQueueUrl(): Promise<string> {
    this.queueUrl ??= this.client
      .send(new CreateQueueCommand({ QueueName: this.options.queueName }))
      .then((res) => res.QueueUrl!);
    return this.queueUrl;
  }
}
