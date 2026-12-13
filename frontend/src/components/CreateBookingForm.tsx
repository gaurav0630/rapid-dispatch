'use client';

import { type FormEvent, type ReactNode, useState } from 'react';
import { type ApiError, type NewBooking, createBooking, toApiError } from '@/lib/api';
import { ErrorMessage } from './ErrorMessage';
import styles from './board.module.css';

// Picking an area fills the coordinates, so nobody has to type latitude and longitude.
const AREAS = [
  { name: 'Ameerpet', lat: 17.4375, lng: 78.4482 },
  { name: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
  { name: 'Charminar', lat: 17.3616, lng: 78.4747 },
  { name: 'Gachibowli', lat: 17.4401, lng: 78.3489 },
  { name: 'HITEC City', lat: 17.4435, lng: 78.3772 },
  { name: 'Kukatpally', lat: 17.4948, lng: 78.3996 },
  { name: 'LB Nagar', lat: 17.3457, lng: 78.5522 },
  { name: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
];

const EMPTY = {
  patientName: '',
  callerPhone: '',
  pickupAddress: '',
  area: AREAS[0]!.name,
  pickupLat: String(AREAS[0]!.lat),
  pickupLng: String(AREAS[0]!.lng),
  priority: 'normal',
  requestedType: 'BLS',
  notes: '',
};

export function CreateBookingForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const set = (field: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  function pickArea(name: string) {
    const area = AREAS.find((a) => a.name === name);
    if (area) setForm((f) => ({ ...f, area: area.name, pickupLat: String(area.lat), pickupLng: String(area.lng) }));
  }

  /** The API's message for one field, shown right under that input. */
  const fieldError = (field: string) => error?.details.find((d) => d.field === field)?.message;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // No client-side validation copy: the API's zod schema is the single source of truth,
      // and its 400 answer is shown field by field.
      const input: NewBooking = {
        patientName: form.patientName,
        callerPhone: form.callerPhone,
        pickupAddress: form.pickupAddress,
        pickupLat: Number(form.pickupLat),
        pickupLng: Number(form.pickupLng),
        priority: form.priority as NewBooking['priority'],
        requestedType: form.requestedType as NewBooking['requestedType'],
        ...(form.notes.trim() && { notes: form.notes }),
      };
      await createBooking(input);
      setForm(EMPTY);
      await onCreated();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <h2>New booking</h2>

      <Field label="Patient name" error={fieldError('patientName')}>
        <input value={form.patientName} onChange={set('patientName')} />
      </Field>
      <Field label="Caller phone" error={fieldError('callerPhone')}>
        <input value={form.callerPhone} onChange={set('callerPhone')} placeholder="+919876543210" />
      </Field>
      <Field label="Pickup address" error={fieldError('pickupAddress')}>
        <input value={form.pickupAddress} onChange={set('pickupAddress')} />
      </Field>
      <Field label="Area (fills coordinates)">
        <select value={form.area} onChange={(e) => pickArea(e.target.value)}>
          {AREAS.map((a) => (
            <option key={a.name}>{a.name}</option>
          ))}
        </select>
      </Field>
      <div className={styles.row}>
        <Field label="Latitude" error={fieldError('pickupLat')}>
          <input value={form.pickupLat} onChange={set('pickupLat')} inputMode="decimal" />
        </Field>
        <Field label="Longitude" error={fieldError('pickupLng')}>
          <input value={form.pickupLng} onChange={set('pickupLng')} inputMode="decimal" />
        </Field>
      </div>
      <div className={styles.row}>
        <Field label="Priority">
          <select value={form.priority} onChange={set('priority')}>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>
        </Field>
        <Field label="Type">
          <select value={form.requestedType} onChange={set('requestedType')}>
            <option value="BLS">BLS</option>
            <option value="ALS">ALS</option>
          </select>
        </Field>
      </div>
      <Field label="Notes" error={fieldError('notes')}>
        <textarea value={form.notes} onChange={set('notes')} rows={2} />
      </Field>

      <button type="submit" disabled={busy}>
        {busy ? 'Creating…' : 'Create booking'}
      </button>
      {error && <ErrorMessage error={error} />}
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
      {error && <span className={styles.fieldError}>{error}</span>}
    </label>
  );
}
