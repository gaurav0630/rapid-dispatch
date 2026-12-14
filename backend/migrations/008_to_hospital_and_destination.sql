-- to_hospital is an active status: the ambulance is still carrying the patient.

-- The ambulance must be set in every status after requested.
ALTER TABLE bookings DROP CONSTRAINT bookings_status_matches_ambulance;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_matches_ambulance CHECK (
  (status = 'requested' AND ambulance_id IS NULL)
  OR (status IN ('assigned', 'en_route', 'at_pickup', 'to_hospital', 'completed') AND ambulance_id IS NOT NULL)
  OR status = 'cancelled'
);

-- One active booking per ambulance, now counting to_hospital as active too.
DROP INDEX bookings_one_active_per_ambulance;
CREATE UNIQUE INDEX bookings_one_active_per_ambulance
  ON bookings (ambulance_id)
  WHERE status IN ('assigned', 'en_route', 'at_pickup', 'to_hospital');

-- Where the patient is taken. Required for new bookings (the API validates it);
-- bookings created before this column existed are marked as not recorded.
ALTER TABLE bookings ADD COLUMN destination_hospital text;
UPDATE bookings SET destination_hospital = 'Not recorded' WHERE destination_hospital IS NULL;
ALTER TABLE bookings
  ALTER COLUMN destination_hospital SET NOT NULL,
  ADD CONSTRAINT bookings_destination_hospital_not_blank CHECK (btrim(destination_hospital) <> '');
