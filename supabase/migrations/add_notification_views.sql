-- Add table to track when users last viewed their notifications
CREATE TABLE IF NOT EXISTS public.notification_views (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
  last_viewed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Enable RLS
ALTER TABLE public.notification_views ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view own notification views" ON public.notification_views
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own notification views" ON public.notification_views
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own notification views" ON public.notification_views
  FOR UPDATE USING (auth.uid() = user_id);
