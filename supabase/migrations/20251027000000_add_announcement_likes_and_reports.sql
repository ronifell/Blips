-- ============================================================================
-- ADD ANNOUNCEMENT LIKES AND REPORTS TABLES
-- ============================================================================
-- Adds support for liking and reporting announcements
-- ============================================================================

-- ============================================================================
-- TABLE: announcement_likes
-- ============================================================================
-- Track which users have liked which announcements
-- ============================================================================

CREATE TABLE IF NOT EXISTS announcement_likes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  -- Ensure each user can only like an announcement once
  UNIQUE(announcement_id, user_id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_announcement_likes_announcement_id ON announcement_likes(announcement_id);
CREATE INDEX IF NOT EXISTS idx_announcement_likes_user_id ON announcement_likes(user_id);
CREATE INDEX IF NOT EXISTS idx_announcement_likes_created_at ON announcement_likes(created_at DESC);

-- ============================================================================
-- TABLE: announcement_reports
-- ============================================================================
-- Track reports on announcements
-- ============================================================================

CREATE TABLE IF NOT EXISTS announcement_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'action_taken'))
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_announcement_reports_announcement_id ON announcement_reports(announcement_id);
CREATE INDEX IF NOT EXISTS idx_announcement_reports_reporter_id ON announcement_reports(reporter_id);
CREATE INDEX IF NOT EXISTS idx_announcement_reports_status ON announcement_reports(status);
CREATE INDEX IF NOT EXISTS idx_announcement_reports_created_at ON announcement_reports(created_at DESC);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- Enable RLS
ALTER TABLE announcement_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcement_reports ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES: announcement_likes
-- ============================================================================

-- SELECT: Users can view all likes (to show like counts)
CREATE POLICY "Users can view announcement likes"
  ON announcement_likes FOR SELECT
  USING (true);

-- INSERT: Users can like announcements
CREATE POLICY "Users can like announcements"
  ON announcement_likes FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- DELETE: Users can unlike their own likes
CREATE POLICY "Users can unlike announcements"
  ON announcement_likes FOR DELETE
  USING (auth.uid() = user_id);

-- ============================================================================
-- RLS POLICIES: announcement_reports
-- ============================================================================

-- SELECT: Users can view their own reports
CREATE POLICY "Users can view their own announcement reports"
  ON announcement_reports FOR SELECT
  USING (auth.uid() = reporter_id);

-- INSERT: Users can report announcements
CREATE POLICY "Users can report announcements"
  ON announcement_reports FOR INSERT
  WITH CHECK (auth.uid() = reporter_id);

-- ============================================================================
-- COMMENTS (Documentation)
-- ============================================================================

COMMENT ON TABLE announcement_likes IS 'Tracks which users have liked which announcements';
COMMENT ON TABLE announcement_reports IS 'Tracks user reports on announcements for moderation';
