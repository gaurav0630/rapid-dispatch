-- Shared trigger function: keeps updated_at correct even if a query forgets to set it.
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE ambulances (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_sign           text NOT NULL UNIQUE,          -- what dispatchers say on the radio, e.g. 'HYD-ALS-01'
  registration_number text NOT NULL UNIQUE,          -- vehicle plate, e.g. 'TS09AB1234'
  type                ambulance_type NOT NULL,
  is_on_duty          boolean NOT NULL DEFAULT true, -- off duty = never offered for dispatch
  -- Last known position. Plain lat/lng instead of PostGIS: enough for one city.
  current_lat         double precision,
  current_lng         double precision,
  location_updated_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ambulances_lat_range CHECK (current_lat BETWEEN -90 AND 90),
  CONSTRAINT ambulances_lng_range CHECK (current_lng BETWEEN -180 AND 180),
  -- A position is either fully known (lat, lng and when) or not known at all.
  CONSTRAINT ambulances_location_complete CHECK (
    (current_lat IS NULL AND current_lng IS NULL AND location_updated_at IS NULL)
    OR (current_lat IS NOT NULL AND current_lng IS NOT NULL AND location_updated_at IS NOT NULL)
  )
);

CREATE TRIGGER ambulances_set_updated_at
  BEFORE UPDATE ON ambulances
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
