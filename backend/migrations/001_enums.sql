-- Enums keep the allowed values in the database itself, so a typo like 'asigned'
-- can never be stored, no matter which code path writes the row.

-- BLS = Basic Life Support, ALS = Advanced Life Support (paramedic + cardiac equipment).
CREATE TYPE ambulance_type AS ENUM ('BLS', 'ALS');

-- Lifecycle of a booking. The "active" ones (assigned, en_route, arrived) are the
-- states where an ambulance is committed to this booking.
CREATE TYPE booking_status AS ENUM (
  'pending',    -- created, no ambulance yet
  'assigned',   -- ambulance chosen by dispatcher
  'en_route',   -- ambulance driving to pickup
  'arrived',    -- ambulance at pickup location
  'completed',  -- patient handed over, trip closed
  'cancelled'   -- closed without completing
);
