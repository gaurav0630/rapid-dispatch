'use client';

import { type FormEvent, type ReactNode, useState } from 'react';
import {
  type AmbulanceType,
  type ApiError,
  type NewBooking,
  type Priority,
  assignBooking,
  createBooking,
  listAmbulances,
  toApiError,
} from '@/lib/api';
import { nearestArea, previewDispatch, previewEtaMinutes } from '@/lib/geo';
import { HOSPITALS } from '@/lib/hospitals';
import { PRIORITY_CHIP, PRIORITY_LABEL, formatRegistration } from '@/lib/labels';
import { toastError, toastSuccess } from '@/lib/toast';
import { usePolling } from '@/lib/usePolling';
import { CityMap, MapSquare, PickupPin } from './CityMap';
import { Drawer } from './Drawer';
import { Select } from './Select';
import { AMBULANCE_TYPE_OPTIONS } from './selectOptions';
import styles from './create.module.css';

const FORM_ID = 'new-booking';
const FLEET_POLL_MS = 10_000;

const PRIORITY_HINT: Record<Priority, string> = {
  critical: 'Life threatening. ALS first.',
  urgent: 'Needs care soon',
  normal: 'Stable transfer',
};

const EMPTY = {
  patientName: '',
  callerPhone: '',
  pickupAddress: '',
  pickupLat: '17.4435', // HITEC City, until the map or the fields say otherwise
  pickupLng: '78.3772',
  destinationHospital: '',
  priority: 'normal' as Priority,
  requestedType: 'BLS' as AmbulanceType,
  notes: '',
};

type Props = { onClose: () => void; onCreated: () => void };

/** The New booking panel: filled in while the caller is on the line. */
export function CreateBookingForm({ onClose, onCreated }: Props) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const { data: fleet } = usePolling((signal) => listAmbulances(signal), FLEET_POLL_MS);

  const set = (field: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  /** The API's message for one field, shown right under that input. */
  const fieldError = (field: string) => error?.details.find((d) => d.field === field)?.message;
  const invalid = (field: string) => (fieldError(field) ? 'invalid' : undefined);

  const lat = Number(form.pickupLat);
  const lng = Number(form.pickupLng);
  const pickup = Number.isFinite(lat) && Number.isFinite(lng) && form.pickupLat !== '' && form.pickupLng !== '' ? { lat, lng } : null;
  const preview = pickup && fleet ? previewDispatch(pickup, form.priority, form.requestedType, fleet.items) : null;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Which footer button sent the form: "Create" or "Create and assign".
    const andAssign = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'assign';
    setBusy(true);
    setError(null);
    try {
      // No client-side validation copy: the API's zod schema is the single source of truth,
      // and its 400 answer is shown field by field.
      const input: NewBooking = {
        patientName: form.patientName,
        callerPhone: form.callerPhone,
        pickupAddress: form.pickupAddress,
        pickupLat: lat,
        pickupLng: lng,
        destinationHospital: form.destinationHospital,
        priority: form.priority,
        requestedType: form.requestedType,
        ...(form.notes.trim() && { notes: form.notes }),
      };
      const created = await createBooking(input);
      if (andAssign) {
        try {
          const assigned = await assignBooking(created.id);
          toastSuccess(`Booking created and assigned`, assigned.history.at(-1)?.note ?? created.patientName);
        } catch (err) {
          // The booking exists either way; it waits in Requested for the dispatcher to retry.
          toastError(toApiError(err));
        }
      } else {
        toastSuccess('Booking created', `${created.patientName}, ${created.pickupAddress}`);
      }
      onCreated();
    } catch (err) {
      // The toast says what went wrong; field errors also stay under their inputs until the next submit.
      const apiError = toApiError(err);
      setError(apiError);
      toastError(apiError);
    } finally {
      setBusy(false);
    }
  }

  const footer = (
    <>
      <button type="button" className="btn btn-strong" onClick={onClose} disabled={busy}>
        Cancel
      </button>
      <button type="submit" form={FORM_ID} value="create" className="btn btn-outline" disabled={busy}>
        <span className="desktop-only">Create</span>
        <span className="mobile-only">Create only</span>
      </button>
      <button type="submit" form={FORM_ID} value="assign" className={`btn btn-primary ${styles.main}`} disabled={busy}>
        {busy ? (
          'Creating…'
        ) : (
          <>
            <span className="desktop-only">Create and assign</span>
            <span className="mobile-only">Create and assign nearest</span>
          </>
        )}
      </button>
    </>
  );

  return (
    <Drawer
      label="New booking"
      head={
        <>
          <h2>New booking</h2>
          <p>
            <span className="desktop-only">Fill this in while the caller is on the line</span>
            <span className="mobile-only">Caller on the line</span>
          </p>
        </>
      }
      footer={footer}
      footerClassName={styles.footer}
      onClose={onClose}
    >
      <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
        {error && (
          <div role="alert" className="alert">
            {error.details.length > 0 ? (
              <>
                <strong>
                  {error.status} · {error.details.length} field{error.details.length === 1 ? ' needs' : 's need'} fixing.
                </strong>{' '}
                The booking was not created. Check the highlighted fields.
              </>
            ) : (
              <>
                <strong>{error.status ? `${error.status} · ` : ''}The booking was not created.</strong> {error.message}
              </>
            )}
          </div>
        )}

        <fieldset className={styles.priorities}>
          <legend className="field-label">Priority</legend>
          <div className={styles.priorityGrid}>
            {(['critical', 'urgent', 'normal'] as const).map((p) => (
              <label key={p} className={`${styles.priority} ${form.priority === p ? styles.priorityOn : ''}`}>
                <span className={styles.priorityName} style={{ color: PRIORITY_CHIP[p].color }}>
                  <input
                    type="radio"
                    name="priority"
                    value={p}
                    checked={form.priority === p}
                    onChange={() => setForm((f) => ({ ...f, priority: p }))}
                  />
                  {PRIORITY_LABEL[p]}
                </span>
                <span className={styles.priorityHint}>{PRIORITY_HINT[p]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className={styles.row}>
          <Field id="nb-name" label="Patient name" error={fieldError('patientName')}>
            <input id="nb-name" className={invalid('patientName')} value={form.patientName} onChange={set('patientName')} autoComplete="off" />
          </Field>
          <Field id="nb-phone" label="Phone" error={fieldError('callerPhone')}>
            <input
              id="nb-phone"
              className={invalid('callerPhone')}
              value={form.callerPhone}
              onChange={set('callerPhone')}
              placeholder="+919876543210"
              inputMode="tel"
              autoComplete="off"
            />
          </Field>
        </div>

        <Field id="nb-address" label="Pickup address" error={fieldError('pickupAddress')}>
          <input
            id="nb-address"
            className={invalid('pickupAddress')}
            value={form.pickupAddress}
            onChange={set('pickupAddress')}
            placeholder="e.g. Madhapur, Hitech City Rd"
          />
        </Field>

        <Field id="nb-hospital" label="Destination hospital" error={fieldError('destinationHospital')}>
          <input
            id="nb-hospital"
            className={invalid('destinationHospital')}
            value={form.destinationHospital}
            onChange={set('destinationHospital')}
            list="nb-hospitals"
            placeholder="Pick from the list or type a name"
            autoComplete="off"
          />
          <datalist id="nb-hospitals">
            {HOSPITALS.map((h) => (
              <option key={h} value={h} />
            ))}
          </datalist>
        </Field>

        <div className={styles.location}>
          <div className={styles.locationHead}>
            <span className="field-label">Pickup location</span>
            <span className={styles.hint}>Tap the map or type it</span>
          </div>
          <CityMap
            label={pickup ? `Map with the pickup pin near ${nearestArea(pickup)}` : 'Map of Hyderabad'}
            height={150}
            onPick={(point) => setForm((f) => ({ ...f, pickupLat: String(point.lat), pickupLng: String(point.lng) }))}
          >
            {fleet?.items
              .filter((a) => a.status === 'available' && a.currentLat !== null && a.currentLng !== null)
              .map((a) => <MapSquare key={a.id} at={{ lat: a.currentLat!, lng: a.currentLng! }} color="var(--success)" />)}
            {pickup && <PickupPin at={pickup} label={form.pickupAddress.trim() || nearestArea(pickup)} />}
          </CityMap>
          <div className={styles.row}>
            <Field id="nb-lat" label="Latitude" error={fieldError('pickupLat')}>
              <input id="nb-lat" className={`mono ${styles.coord} ${invalid('pickupLat') ?? ''}`} value={form.pickupLat} onChange={set('pickupLat')} inputMode="decimal" />
            </Field>
            <Field id="nb-lng" label="Longitude" error={fieldError('pickupLng')}>
              <input id="nb-lng" className={`mono ${styles.coord} ${invalid('pickupLng') ?? ''}`} value={form.pickupLng} onChange={set('pickupLng')} inputMode="decimal" />
            </Field>
          </div>
        </div>

        <div className={styles.row}>
          <div className="field">
            <span className="field-label">Ambulance needed</span>
            <Select
              aria-label="Ambulance needed"
              value={form.requestedType}
              onChange={(requestedType) => setForm((f) => ({ ...f, requestedType }))}
              options={AMBULANCE_TYPE_OPTIONS}
            />
          </div>
          <Field id="nb-notes" label="Notes (optional)" error={fieldError('notes')}>
            <input id="nb-notes" className={invalid('notes')} value={form.notes} onChange={set('notes')} placeholder="e.g. 3rd floor, no lift" />
          </Field>
        </div>

        <div className={styles.nearby}>
          <div className="field-label">Nearest free ambulances</div>
          {!fleet ? (
            <span className={styles.hint}>Loading the fleet…</span>
          ) : !preview || preview.nearby.length === 0 ? (
            <span className={styles.hint}>
              {pickup ? 'No ambulance is free right now. The booking will wait in Requested.' : 'Enter the pickup to see them.'}
            </span>
          ) : (
            <>
              {preview.nearby.map((unit) => {
                const picked = unit === preview.pick;
                return (
                  <div key={unit.ambulance.id} className={`${styles.unit} ${picked ? styles.unitPicked : ''}`}>
                    <span
                      className="chip"
                      style={picked ? { background: 'var(--success)', color: '#fff' } : { background: 'var(--subtle)', color: 'var(--subtle-text)' }}
                    >
                      {unit.ambulance.type}
                    </span>
                    <span className={`mono ${styles.unitReg}`}>{formatRegistration(unit.ambulance.registrationNumber)}</span>
                    <span className={picked ? styles.kmPicked : styles.km}>{unit.km.toFixed(1)} km</span>
                  </div>
                );
              })}
              {preview.pick && <span className={styles.pickNote}>{pickReason(form.priority, form.requestedType, preview.pick)}</span>}
            </>
          )}
        </div>
      </form>
    </Drawer>
  );
}

/** Why the highlighted unit would be sent, e.g. "Critical, so the nearest ALS is picked: about 6 min away". */
function pickReason(priority: Priority, requestedType: AmbulanceType, pick: { ambulance: { type: AmbulanceType }; km: number }) {
  const eta = `about ${previewEtaMinutes(pick.km)} min away`;
  const wantsAls = priority === 'critical' || requestedType === 'ALS';
  if (wantsAls && pick.ambulance.type === 'ALS') {
    return `${priority === 'critical' ? 'Critical' : 'ALS asked for'}, so the nearest ALS is picked: ${eta}`;
  }
  if (wantsAls) return `No ALS is free, so the nearest unit is picked: ${eta}`;
  return `The nearest free unit is picked: ${eta}`;
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
