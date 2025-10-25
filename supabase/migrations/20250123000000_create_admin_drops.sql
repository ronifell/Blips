-- Create admin_drops table for placing special markers on the map
CREATE TABLE admin_drops (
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
  created_by UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add RLS policies
ALTER TABLE admin_drops ENABLE ROW LEVEL SECURITY;

-- Everyone can read active drops
CREATE POLICY "Active drops are visible to everyone"
  ON admin_drops FOR SELECT
  USING (is_active = true);

-- Only admins can insert drops
CREATE POLICY "Admins can insert drops"
  ON admin_drops FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.is_admin = true
    )
  );

-- Only admins can update drops
CREATE POLICY "Admins can update drops"
  ON admin_drops FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.is_admin = true
    )
  );

-- Only admins can delete drops
CREATE POLICY "Admins can delete drops"
  ON admin_drops FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.is_admin = true
    )
  );

-- Create index for location-based queries
CREATE INDEX idx_admin_drops_location ON admin_drops(latitude, longitude);
CREATE INDEX idx_admin_drops_active ON admin_drops(is_active);
CREATE INDEX idx_admin_drops_created_at ON admin_drops(created_at DESC);

-- Add trigger to update updated_at timestamp
CREATE TRIGGER update_admin_drops_updated_at
  BEFORE UPDATE ON admin_drops
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
