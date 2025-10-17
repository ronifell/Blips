-- Saved Blips table
-- Users can save blips they want to keep for later viewing
CREATE TABLE IF NOT EXISTS public.saved_blips (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
  blip_id UUID REFERENCES public.blips(id) ON DELETE CASCADE NOT NULL,
  saved_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id, blip_id) -- Each user can save a blip only once
);

-- Index for faster queries
CREATE INDEX IF NOT EXISTS idx_saved_blips_user_id ON public.saved_blips(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_blips_blip_id ON public.saved_blips(blip_id);

-- RLS Policies for saved_blips
ALTER TABLE public.saved_blips ENABLE ROW LEVEL SECURITY;

-- Users can view their own saved blips
CREATE POLICY "Users can view their own saved blips"
  ON public.saved_blips
  FOR SELECT
  USING (auth.uid() = user_id);

-- Users can save blips
CREATE POLICY "Users can save blips"
  ON public.saved_blips
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can unsave their blips
CREATE POLICY "Users can unsave their blips"
  ON public.saved_blips
  FOR DELETE
  USING (auth.uid() = user_id);
