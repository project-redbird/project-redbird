CREATE TABLE IF NOT EXISTS analytics_events (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), session_id uuid NOT NULL, event text NOT NULL, referrer text NOT NULL, source text NOT NULL, campaign text NOT NULL, device text NOT NULL);
CREATE INDEX IF NOT EXISTS analytics_events_date ON analytics_events(created_at);

ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
