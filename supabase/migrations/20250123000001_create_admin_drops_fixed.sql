-- Create admin_drops table for placing special markers on the map
CREATE TABLE IF NOT EXISTS admin_drops (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  latitude DECIMAL(10, 8) NOT NULL,
  longitude DECIMAL(11, 8) NOT NULL,
  media_url TEXT,
  media_type TEXT CHECK (media_type IN ('video', 'image', 'coin', 'custom')),
  drop_type TEXT DEFAULT 'test' CHECK (drop_type IN ('test', 'coin', 'event', 'reward')),
  reward_amount INTEGER DEFAULT 0,
  title TEXT NOT NULL,
  description TEXT,
  icon_type TEXT DEFAULT 'coin' CHECK (icon_type IN ('coin', 'star', 'gift', 'trophy', 'custom')),
  icon_url TEXT,
  is_active BOOLEAN DEFAULT true,
  radius INTEGER DEFAULT 100, -- radius in feet for geofence

  -- NEW: Visibility settings
  view_limit INTEGER DEFAULT NULL, -- NULL = unlimited views, 1 = one-time, N = specific number
  views_count INTEGER DEFAULT 0, -- track how many times it's been viewed
  expires_at TIMESTAMP WITH TIME ZONE DEFAULT NULL, -- NULL = never expires, or set specific expiration

  created_by UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add RLS policies
ALTER TABLE admin_drops ENABLE ROW LEVEL SECURITY;

-- Everyone can read active drops that haven't expired and haven't exceeded view limit
CREATE POLICY "Active drops are visible to everyone"
  ON admin_drops FOR SELECT
  USING (
    is_active = true
    AND (expires_at IS NULL OR expires_at > NOW())
    AND (view_limit IS NULL OR views_count < view_limit)
  );

-- Only admins can insert drops (checking users table instead of profiles)
CREATE POLICY "Admins can insert drops"
  ON admin_drops FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Only admins can update drops
CREATE POLICY "Admins can update drops"
  ON admin_drops FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Only admins can delete drops
CREATE POLICY "Admins can delete drops"
  ON admin_drops FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Create index for location-based queries
CREATE INDEX IF NOT EXISTS idx_admin_drops_location ON admin_drops(latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_admin_drops_active ON admin_drops(is_active);
CREATE INDEX IF NOT EXISTS idx_admin_drops_created_at ON admin_drops(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_drops_expires_at ON admin_drops(expires_at);

-- Add trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_admin_drops_updated_at
  BEFORE UPDATE ON admin_drops
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Create table to track who has viewed which drops (for one-time view enforcement)
CREATE TABLE IF NOT EXISTS admin_drop_views (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  drop_id UUID REFERENCES admin_drops(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(drop_id, user_id) -- Each user can only view a drop once
);

-- RLS for views tracking
ALTER TABLE admin_drop_views ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert their own views"
  ON admin_drop_views FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can read their own views"
  ON admin_drop_views FOR SELECT
  USING (auth.uid() = user_id);

-- Create index for faster view lookups
CREATE INDEX IF NOT EXISTS idx_admin_drop_views_user ON admin_drop_views(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_drop_views_drop ON admin_drop_views(drop_id);
