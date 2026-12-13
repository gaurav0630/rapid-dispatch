CREATE TABLE bookings (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_name   text NOT NULL,
  caller_phone   text NOT NULL,
  pickup_address text NOT NULL,
  pickup_lat     double precision NOT NULL,
  pickup_lng     double precision NOT NULL,
  requested_type ambulance_type NOT NULL DEFAULT 'BLS',
  notes          text,
  status         booking_status NOT NULL DEFAULT 'pending',
  -- NULL until a dispatcher assigns one. RESTRICT: an ambulance with bookings can't be deleted.
  ambulance_id   uuid REFERENCES ambulances (id) ON DELETE RESTRICT,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT bookings_patient_name_not_blank CHECK (btrim(patient_name) <> ''),
  CONSTRAINT bookings_caller_phone_not_blank CHECK (btrim(caller_phone) <> ''),
  CONSTRAINT bookings_pickup_address_not_blank CHECK (btrim(pickup_address) <> ''),
  CONSTRAINT bookings_pickup_lat_range CHECK (pickup_lat BETWEEN -90 AND 90),
  CONSTRAINT bookings_pickup_lng_range CHECK (pickup_lng BETWEEN -180 AND 180),
  -- Status and ambulance must agree: 'pending' has no ambulance; once assigned
  -- (and through to completed) there must be one. 'cancelled' may go either way.
  CONSTRAINT bookings_status_matches_ambulance CHECK (
    (status = 'pending' AND ambulance_id IS NULL)
    OR (status IN ('assigned', 'en_route', 'arrived', 'completed') AND ambulance_id IS NOT NULL)
    OR status = 'cancelled'
  )
);

CREATE TRIGGER bookings_set_updated_at
  BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- THE key rule: one ambulance can have at most one active booking.
-- A partial unique index only covers rows matching the WHERE clause, so an ambulance can
-- have many completed/cancelled bookings, but a second active one fails with error 23505.
-- This holds even when two dispatchers click "assign" at the same moment.
CREATE UNIQUE INDEX bookings_one_active_per_ambulance
  ON bookings (ambulance_id)
  WHERE status IN ('assigned', 'en_route', 'arrived');

-- The dispatcher board lists bookings by status, newest first.
CREATE INDEX bookings_status_created_at ON bookings (status, created_at DESC);
