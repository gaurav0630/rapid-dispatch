// The contract every queue implementation follows. The rest of the app only knows this
// interface, so swapping in-memory for SQS is a config change, not a code change.

/** Events published when a booking changes. Each carries what the SMS needs, so the consumer needs no database. */
export type DispatchEvent =
  | {
      type: 'booking.assigned';
      bookingId: string;
      callerPhone: string;
      patientName: string;
      pickupAddress: string;
      ambulanceCallSign: string;
      // Optional so messages queued before this field existed still parse. null = no estimate.
      etaMinutes?: number | null;
      occurredAt: string; // ISO timestamp
    }
  | {
      type: 'booking.completed';
      bookingId: string;
      callerPhone: string;
      patientName: string;
      ambulanceCallSign: string;
      occurredAt: string;
    };

/** Resolve = handled. Throw = not handled: SQS delivers it again later; in memory it is only logged. */
export type EventHandler = (event: DispatchEvent) => Promise<void>;

export interface Queue {
  /** Resolves once the queue has accepted the event, not once a consumer has handled it. */
  publish(event: DispatchEvent): Promise<void>;
  /** Starts delivering events to `handler`. Returns a function that stops delivery. */
  subscribe(handler: EventHandler): () => Promise<void>;
}
