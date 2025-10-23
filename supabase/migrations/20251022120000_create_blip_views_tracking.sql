-- Create blip_views table to track who viewed each blip
CREATE TABLE IF NOT EXISTS blip_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blip_id UUID NOT NULL REFERENCES blips(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(blip_id, viewer_id) -- Ensure one view per person per blip
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_blip_views_blip_id ON blip_views(blip_id);
CREATE INDEX IF NOT EXISTS idx_blip_views_viewer_id ON blip_views(viewer_id);
CREATE INDEX IF NOT EXISTS idx_blip_views_viewed_at ON blip_views(viewed_at);

-- Enable RLS (Row Level Security)
ALTER TABLE blip_views ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Only blip owners can see who viewed their blips
CREATE POLICY "Blip owners can view their blip viewers"
  ON blip_views FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM blips
      WHERE blips.id = blip_views.blip_id
      AND blips.user_id = auth.uid()
    )
  );

-- RLS Policy: Authenticated users can track their own views (for insert)
CREATE POLICY "Users can track their own blip views"
  ON blip_views FOR INSERT
  WITH CHECK (auth.uid() = viewer_id);

-- RLS Policy: Users can delete their own view records
CREATE POLICY "Users can delete own view records"
  ON blip_views FOR DELETE
  USING (auth.uid() = viewer_id);
