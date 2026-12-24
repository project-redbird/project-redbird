CREATE TABLE IF NOT EXISTS analytics_events (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), session_id uuid NOT NULL, event text NOT NULL, referrer text NOT NULL, source text NOT NULL, campaign text NOT NULL, device text NOT NULL);
CREATE INDEX IF NOT EXISTS analytics_events_date ON analytics_events(created_at);

ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

-- Optional anonymous mint-attempt diagnostics; existing records remain intact.
ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS attempt_id uuid;
ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS mint_mode text NOT NULL DEFAULT '';
ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS wallet_method text NOT NULL DEFAULT '';
ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS mint_stage text NOT NULL DEFAULT '';
ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS error_code text NOT NULL DEFAULT '';

-- Shared verified public RTFL mint-recipient checkpoint (no visitor data).
CREATE TABLE IF NOT EXISTS rtfl_mint_checkpoint (
  id integer PRIMARY KEY CHECK (id = 1),
  checkpoint jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
