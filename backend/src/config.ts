// Central place for environment config, so the rest of the code never reads process.env directly.
export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgres://rapid:rapid@localhost:5433/rapid_dispatch',
  // 'memory' (default): events stay inside the API process. 'sqs': events go to SQS (LocalStack locally).
  queueDriver: (process.env.QUEUE_DRIVER ?? 'memory') as 'memory' | 'sqs',
  sqs: {
    region: process.env.AWS_REGION ?? 'ap-south-1', // Mumbai, the closest AWS region to Hyderabad
    // Set to LocalStack locally. Leave empty on real AWS, where the SDK finds the endpoint itself.
    endpoint: process.env.SQS_ENDPOINT ?? 'http://localhost:4566',
    queueName: process.env.SQS_QUEUE_NAME ?? 'rapid-dispatch-notifications',
  },
};
