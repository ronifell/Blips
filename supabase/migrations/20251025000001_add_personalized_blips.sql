-- Migration: Add personalized blips feature
-- This enables users to drop blips for specific people or groups

-- Add privacy setting to users table for controlling who can send them personalized blips
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS allow_personalized_blips_from TEXT
DEFAULT 'anyone'
CHECK (allow_personalized_blips_from IN ('anyone', 'friends_only'));

COMMENT ON COLUMN public.users.allow_personalized_blips_from IS 'Controls who can send personalized blips to this user: "anyone" or "friends_only"';

-- Add flag to blips table to indicate if it's a personalized blip
ALTER TABLE public.blips
ADD COLUMN IF NOT EXISTS is_personalized BOOLEAN DEFAULT false;

COMMENT ON COLUMN public.blips.is_personalized IS 'True if this blip was dropped specifically for certain users';

-- Create blip_recipients junction table to track who personalized blips are for
CREATE TABLE IF NOT EXISTS public.blip_recipients (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  blip_id UUID REFERENCES public.blips(id) ON DELETE CASCADE NOT NULL,
  recipient_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
  notified BOOLEAN DEFAULT false,
  viewed BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(blip_id, recipient_id)
);

COMMENT ON TABLE public.blip_recipients IS 'Tracks recipients of personalized blips';
COMMENT ON COLUMN public.blip_recipients.notified IS 'True if recipient has been notified about this personalized blip';
COMMENT ON COLUMN public.blip_recipients.viewed IS 'True if recipient has viewed this personalized blip';

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_blip_recipients_blip_id ON public.blip_recipients(blip_id);
CREATE INDEX IF NOT EXISTS idx_blip_recipients_recipient_id ON public.blip_recipients(recipient_id);
CREATE INDEX IF NOT EXISTS idx_blip_recipients_viewed ON public.blip_recipients(recipient_id, viewed);

-- Enable RLS on blip_recipients table
ALTER TABLE public.blip_recipients ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view recipient records for blips they created or are recipients of
CREATE POLICY "Users can view blip recipients for their own blips or where they are recipients"
ON public.blip_recipients
FOR SELECT
USING (
  auth.uid() IN (
    SELECT user_id FROM public.blips WHERE id = blip_id
  )
  OR auth.uid() = recipient_id
);

-- Policy: Users can insert recipient records for blips they create
CREATE POLICY "Users can add recipients to their own blips"
ON public.blip_recipients
FOR INSERT
WITH CHECK (
  auth.uid() IN (
    SELECT user_id FROM public.blips WHERE id = blip_id
  )
);

-- Policy: Users can update recipient records (for marking as viewed/notified)
CREATE POLICY "Users can update recipient records"
ON public.blip_recipients
FOR UPDATE
USING (
  auth.uid() = recipient_id
  OR auth.uid() IN (
    SELECT user_id FROM public.blips WHERE id = blip_id
  )
);

-- Policy: Users can delete recipient records from their own blips
CREATE POLICY "Users can delete recipients from their own blips"
ON public.blip_recipients
FOR DELETE
USING (
  auth.uid() IN (
    SELECT user_id FROM public.blips WHERE id = blip_id
  )
);

-- Function to check if user can send personalized blip to recipient
CREATE OR REPLACE FUNCTION can_send_personalized_blip(
  sender_id UUID,
  recipient_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  recipient_setting TEXT;
  are_friends BOOLEAN;
BEGIN
  -- Get recipient's privacy setting
  SELECT allow_personalized_blips_from INTO recipient_setting
  FROM public.users
  WHERE id = recipient_id;

  -- If recipient allows from anyone, return true
  IF recipient_setting = 'anyone' THEN
    RETURN TRUE;
  END IF;

  -- If recipient only allows from friends, check friendship
  IF recipient_setting = 'friends_only' THEN
    -- Check if they are friends (mutual follow)
    SELECT EXISTS (
      SELECT 1 FROM public.followers f1
      INNER JOIN public.followers f2
        ON f1.follower_id = f2.following_id
        AND f1.following_id = f2.follower_id
      WHERE f1.follower_id = sender_id
        AND f1.following_id = recipient_id
    ) INTO are_friends;

    RETURN are_friends;
  END IF;

  -- Default to false
  RETURN FALSE;
END;
$$;

COMMENT ON FUNCTION can_send_personalized_blip IS 'Checks if sender can send personalized blip to recipient based on privacy settings';
