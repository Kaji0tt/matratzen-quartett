-- Multiplayer rooms for the `game` edge function.
-- The whole room, including every player's hidden pile and the token hashes,
-- lives in one row so each move is a single optimistic-locked update.
-- Browsers never read this table: they talk to the edge function, which uses
-- the service role, and receive public updates over Realtime broadcast.
BEGIN;

CREATE TABLE public.game_rooms (
  code        TEXT PRIMARY KEY CHECK (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$'),
  host_id     UUID NOT NULL,
  settings    JSONB NOT NULL DEFAULT '{"deck":"street","mode":"classic"}'::jsonb,
  players     JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(players) = 'array'),
  game        JSONB,
  notice      TEXT,
  version     INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.game_rooms IS
  'Live Quartett rooms. Only the game edge function (service role) reads or writes them; rows expire after 12 hours without activity.';

CREATE INDEX game_rooms_updated_at_idx ON public.game_rooms (updated_at);

-- RLS on without any policy: anon and authenticated get nothing, even if grants change later.
ALTER TABLE public.game_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.game_rooms FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_rooms TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
