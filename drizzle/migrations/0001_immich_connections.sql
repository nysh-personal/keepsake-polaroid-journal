CREATE TABLE public.immich_connections (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  server_url text NOT NULL,
  api_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.immich_connections TO authenticated;
GRANT ALL ON public.immich_connections TO service_role;
ALTER TABLE public.immich_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own select" ON public.immich_connections FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own insert" ON public.immich_connections FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own update" ON public.immich_connections FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own delete" ON public.immich_connections FOR DELETE TO authenticated USING (auth.uid() = user_id);