-- ETA quoted when an ambulance is assigned (see src/domain/eta.ts for how it is estimated).
-- All three stay NULL until assignment, and also when the assigned ambulance had no known
-- location (no distance, so no honest estimate). They are kept after the trip ends, so the
-- quote can later be compared with the real arrival time in booking_status_history.
ALTER TABLE bookings
  ADD COLUMN pickup_distance_km double precision, -- straight line, ambulance → pickup, at assignment
  ADD COLUMN eta_minutes        integer,          -- the figure told to the caller
  ADD COLUMN eta_at             timestamptz,      -- assignment time + eta_minutes
  ADD CONSTRAINT bookings_eta_positive CHECK (eta_minutes IS NULL OR eta_minutes > 0),
  ADD CONSTRAINT bookings_distance_non_negative CHECK (pickup_distance_km IS NULL OR pickup_distance_km >= 0),
  -- All three set, or none: a half-written ETA would be misleading.
  ADD CONSTRAINT bookings_eta_complete CHECK (
    (pickup_distance_km IS NULL) = (eta_minutes IS NULL) AND (eta_minutes IS NULL) = (eta_at IS NULL)
  );
