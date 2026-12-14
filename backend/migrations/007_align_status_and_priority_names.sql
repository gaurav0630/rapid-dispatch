-- Align the stored values with the assignment's vocabulary:
--   booking_status:   pending -> requested, arrived -> at_pickup, plus a new to_hospital step
--   booking_priority: high -> urgent
--
-- RENAME VALUE keeps each value's identity (its OID), so existing rows, the column default,
-- the bookings_status_matches_ambulance CHECK and the partial unique index all follow the
-- rename automatically. Nothing has to be rewritten.
ALTER TYPE booking_status RENAME VALUE 'pending' TO 'requested';
ALTER TYPE booking_status RENAME VALUE 'arrived' TO 'at_pickup';

-- Enum order matters (it is the sort order), so to_hospital goes between at_pickup and completed.
-- A value added here cannot be USED until this transaction commits, which is why the
-- constraint and index that mention it are in 008.
ALTER TYPE booking_status ADD VALUE 'to_hospital' AFTER 'at_pickup';

ALTER TYPE booking_priority RENAME VALUE 'high' TO 'urgent';
