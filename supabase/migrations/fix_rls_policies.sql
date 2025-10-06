-- Temporarily simplify RLS policies to diagnose issue

-- Drop all existing policies
DROP POLICY IF EXISTS "Users can view public blips" ON blips;
DROP POLICY IF EXISTS "Users can view their own blips" ON blips;
DROP POLICY IF EXISTS "Users can view friends only blips from friends" ON blips;
DROP POLICY IF EXISTS "Users can insert their own blips" ON blips;
DROP POLICY IF EXISTS "Users can update their own blips" ON blips;
DROP POLICY IF EXISTS "Users can delete their own blips" ON blips;

-- Create simple policies that allow everything for testing
CREATE POLICY "Allow all SELECT" ON blips FOR SELECT USING (true);
CREATE POLICY "Allow own INSERT" ON blips FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Allow own UPDATE" ON blips FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Allow own DELETE" ON blips FOR DELETE USING (auth.uid() = user_id);
