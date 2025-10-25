/**
 * Video Reply Types
 *
 * Video replies are video responses that users can record in response to blips.
 * - Only visible to the blip owner (private)
 * - Limited to 2 replies per user per blip within 24 hours
 * - Never expire (unlike blips which expire after 7 days)
 * - Support likes from the blip owner
 */

export interface VideoReply {
  id: string;
  blip_id: string;
  replied_by: string;
  video_url: string;
  thumbnail_url: string | null;
  location_lat: number;
  location_lon: number;
  is_read: boolean;
  likes_count: number;
  created_at: string;
  updated_at: string;

  // Joined data (when fetching with user info)
  replier?: {
    id: string;
    username: string;
    avatar_url: string | null;
  };

  // Client-side only
  hasLiked?: boolean; // Whether the current user has liked this reply
}

export interface VideoReplyLike {
  id: string;
  reply_id: string;
  user_id: string;
  created_at: string;
}

export interface CreateVideoReplyInput {
  blip_id: string;
  video_url: string;
  thumbnail_url?: string;
  location_lat: number;
  location_lon: number;
}

export interface UpdateVideoReplyInput {
  is_read?: boolean;
  likes_count?: number;
}

/**
 * Grouped video replies for display in notifications
 * Groups all replies for a single blip together
 */
export interface VideoReplyGroup {
  blip_id: string;
  blip_video_url: string;
  blip_thumbnail_url: string | null;
  total_replies: number;
  unread_replies: number;
  latest_reply: VideoReply;
  replies: VideoReply[];
}

/**
 * Response from checking if user can reply to a blip
 */
export interface CanReplyResponse {
  canReply: boolean;
  repliesInLast24Hours: number;
  remainingReplies: number;
}
