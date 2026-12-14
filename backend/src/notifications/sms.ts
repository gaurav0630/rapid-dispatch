import type { DispatchEvent } from '../queue/queue.js';

export type Sms = { to: string; text: string };

/** The SMS for an event. Pure, so the wording is easy to test and change. */
export function smsFor(event: DispatchEvent): Sms {
  const ref = event.bookingId.slice(0, 8); // short reference the caller can read out
  switch (event.type) {
    case 'booking.assigned':
      return {
        to: event.callerPhone,
        text: `RapidDispatch: Ambulance ${event.ambulanceCallSign} is on its way to ${event.pickupAddress} for ${event.patientName}.${
          event.etaMinutes ? ` Expected in about ${event.etaMinutes} min.` : ''
        } Ref ${ref}.`,
      };
    case 'booking.completed':
      return {
        to: event.callerPhone,
        text: `RapidDispatch: Trip for ${event.patientName} is complete (ambulance ${event.ambulanceCallSign}). Ref ${ref}. Get well soon.`,
      };
  }
}

/** '+919876543210' becomes '+91******3210': logs shouldn't hold full phone numbers. */
export function maskPhone(phone: string): string {
  return phone.length <= 7 ? '****' : phone.slice(0, 3) + '*'.repeat(phone.length - 7) + phone.slice(-4);
}
