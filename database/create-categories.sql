-- Categories Table
-- Run this in your Supabase SQL Editor to create categories for organizing blips

-- Create categories table
CREATE TABLE IF NOT EXISTS categories (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#2DD4BF', -- Default teal color
    icon TEXT, -- Optional emoji or icon name
    description TEXT,
    order_index INTEGER DEFAULT 0, -- For custom ordering
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, name) -- Prevent duplicate category names per user
);

-- Add category_id to blips table
ALTER TABLE blips
ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES categories(id) ON DELETE SET NULL;

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);
CREATE INDEX IF NOT EXISTS idx_blips_category_id ON blips(category_id);
CREATE INDEX IF NOT EXISTS idx_categories_order ON categories(user_id, order_index);

-- Enable Row Level Security
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view their own categories and categories of profiles they can see
CREATE POLICY "Users can view categories"
    ON categories
    FOR SELECT
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM users
            WHERE users.id = categories.user_id
        )
    );

-- Policy: Users can only insert their own categories
CREATE POLICY "Users can insert own categories"
    ON categories
    FOR INSERT
    WITH CHECK (user_id = auth.uid());

-- Policy: Users can only update their own categories
CREATE POLICY "Users can update own categories"
    ON categories
    FOR UPDATE
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- Policy: Users can only delete their own categories
CREATE POLICY "Users can delete own categories"
    ON categories
    FOR DELETE
    USING (user_id = auth.uid());

-- Function to create default "General" category for all existing users
DO $$
DECLARE
    user_record RECORD;
BEGIN
    FOR user_record IN SELECT id FROM auth.users
    LOOP
        INSERT INTO categories (user_id, name, color, description, order_index)
        VALUES (
            user_record.id,
            'General',
            '#2DD4BF',
            'Default category for general blips',
            0
        )
        ON CONFLICT (user_id, name) DO NOTHING;
    END LOOP;
END $$;

-- Trigger to create default "General" category for new users
CREATE OR REPLACE FUNCTION create_default_category()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO categories (user_id, name, color, description, order_index)
    VALUES (NEW.id, 'General', '#2DD4BF', 'Default category for general blips', 0)
    ON CONFLICT (user_id, name) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger on users table to auto-create General category
CREATE OR REPLACE TRIGGER create_default_category_trigger
    AFTER INSERT ON users
    FOR EACH ROW
    EXECUTE FUNCTION create_default_category();

-- Grant permissions
GRANT ALL ON categories TO authenticated;

-- Comments for documentation
COMMENT ON TABLE categories IS 'User-created categories for organizing blips';
COMMENT ON COLUMN categories.name IS 'Category name (e.g., Travel, Food, Friends)';
COMMENT ON COLUMN categories.color IS 'Hex color code for category visualization';
COMMENT ON COLUMN categories.icon IS 'Optional emoji or icon identifier';
COMMENT ON COLUMN categories.order_index IS 'Custom sort order for displaying categories';
