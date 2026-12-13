-- Triage priority set by the call taker. Enum order matters: Postgres sorts enum
-- values in the order they are declared, so ORDER BY priority puts 'critical' first.
CREATE TYPE booking_priority AS ENUM ('critical', 'high', 'normal');

-- DEFAULT fills existing rows too, so NOT NULL is safe on a table that already has data.
ALTER TABLE bookings
  ADD COLUMN priority booking_priority NOT NULL DEFAULT 'normal';

-- The list endpoint filters by status and sorts by priority, then oldest first.
-- This replaces the old (status, created_at DESC) index, which matched that query less well.
DROP INDEX bookings_status_created_at;
CREATE INDEX bookings_status_priority_created_at ON bookings (status, priority, created_at);
