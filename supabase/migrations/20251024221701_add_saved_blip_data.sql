-- Migration: Add location and video data to saved_blips table
-- This allows saved blips to persist even after the original blip is deleted/expired

-- Add new columns to store blip data directly in saved_blips
ALTER TABLE public.saved_blips
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS duration INTEGER,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS blip_created_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS original_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

-- Drop the existing foreign key constraint that cascades on delete
ALTER TABLE public.saved_blips
  DROP CONSTRAINT IF EXISTS saved_blips_blip_id_fkey;

-- Re-add the foreign key constraint with SET NULL instead of CASCADE
-- This way, when a blip is deleted, the saved_blips entry remains but blip_id becomes null
ALTER TABLE public.saved_blips
  ADD CONSTRAINT saved_blips_blip_id_fkey
  FOREIGN KEY (blip_id)
  REFERENCES public.blips(id)
  ON DELETE SET NULL;

-- Make blip_id nullable since it will be set to null when the original blip is deleted
ALTER TABLE public.saved_blips
  ALTER COLUMN blip_id DROP NOT NULL;

-- Update existing saved_blips to populate the new columns from their referenced blips
UPDATE public.saved_blips sb
SET
  latitude = b.latitude,
  longitude = b.longitude,
  video_url = b.video_url,
  thumbnail_url = b.thumbnail_url,
  title = b.title,
  description = b.description,
  duration = b.duration,
  category_id = b.category_id,
  blip_created_at = b.created_at,
  original_user_id = b.user_id
FROM public.blips b
WHERE sb.blip_id = b.id
  AND sb.latitude IS NULL; -- Only update rows that haven't been populated yet

-- Make the essential columns NOT NULL (latitude, longitude, video_url must be present)
ALTER TABLE public.saved_blips
  ALTER COLUMN latitude SET NOT NULL,
  ALTER COLUMN longitude SET NOT NULL,
  ALTER COLUMN video_url SET NOT NULL;

-- Add comment to the table
COMMENT ON TABLE public.saved_blips IS 'User-saved blips with preserved location and video data, independent of original blip lifecycle';
