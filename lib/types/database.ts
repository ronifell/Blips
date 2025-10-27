// Database types for Blipss

export interface User {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  location: string | null;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface Blip {
  id: string;
  user_id: string;
  video_url: string;
  thumbnail_url: string | null;
  latitude: number;
  longitude: number;
  title: string | null;
  description: string | null;
  duration: number | null;
  views_count: number;
  is_public: boolean;
  visibility: 'public' | 'friends_only' | 'private';
  scheduled_at: string | null;
  delete_at: string | null;
  is_scheduled: boolean;
  category_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlipWithDistance extends Blip {
  distance_meters: number;
  has_viewed?: boolean;
}

export interface Follower {
  id: string;
  follower_id: string;
  following_id: string;
  created_at: string;
}

export interface BlipView {
  id: string;
  blip_id: string;
  viewer_id: string | null;
  viewed_at: string;
}

export interface CreateBlipInput {
  video_url: string;
  latitude: number;
  longitude: number;
  title?: string;
  description?: string;
  duration?: number;
  thumbnail_url?: string;
  visibility?: 'public' | 'friends_only' | 'private';
  scheduled_at?: string | null;
  delete_at?: string | null;
  is_scheduled?: boolean;
  category_id?: string;
  allow_video_replies?: boolean;
  is_personalized?: boolean;
  recipient_ids?: string[];
}

export interface UpdateBlipInput {
  title?: string;
  description?: string;
  is_public?: boolean;
  friends_only?: boolean;
  scheduled_at?: string;
}

export interface SavedBlip {
  id: string;
  user_id: string;
  blip_id: string | null;
  saved_at: string;
  latitude: number;
  longitude: number;
  video_url: string;
  thumbnail_url: string | null;
  title: string | null;
  description: string | null;
  duration: number | null;
  category_id: string | null;
  blip_created_at: string;
  original_user_id: string | null;
}
