-- Append-only audit trail: one row per status change. Answers "when was this
-- ambulance assigned?" and "how long did it take to arrive?" without extra columns on bookings.
CREATE TABLE booking_status_history (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id   uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  from_status  booking_status,          -- NULL for the first row (booking created)
  to_status    booking_status NOT NULL,
  ambulance_id uuid REFERENCES ambulances (id) ON DELETE RESTRICT, -- ambulance at the time of the change
  note         text,                    -- e.g. cancellation reason
  changed_at   timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT booking_status_history_real_change CHECK (from_status IS DISTINCT FROM to_status)
);

-- Timeline of one booking, in order.
CREATE INDEX booking_status_history_booking_changed_at
  ON booking_status_history (booking_id, changed_at);
