export type DropType = 'test' | 'coin' | 'event' | 'reward';
export type MediaType = 'video' | 'image' | 'coin' | 'custom';
export type IconType = 'coin' | 'star' | 'gift' | 'trophy' | 'custom';

export interface AdminDrop {
  id: string;
  latitude: number;
  longitude: number;
  media_url: string | null;
  media_type: MediaType | null;
  drop_type: DropType;
  reward_amount: number;
  title: string;
  description: string | null;
  icon_type: IconType;
  icon_url: string | null;
  is_active: boolean;
  radius: number; // in feet (not meters)
  view_limit: number | null;
  views_count: number;
  expires_at: string | null;
  notification_message: string | null;
  notification_radius_miles: number; // 0.1 to 100 miles
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CreateAdminDropInput {
  latitude: number;
  longitude: number;
  media_url?: string;
  media_type?: MediaType;
  drop_type?: DropType;
  reward_amount?: number;
  title: string;
  description?: string;
  icon_type?: IconType;
  icon_url?: string;
  radius?: number; // in feet (not meters)
  view_limit?: number | null;
  expires_at?: string | null;
  notification_message?: string;
  notification_radius_miles?: number; // 0.1 to 100 miles
  created_by?: string; // User ID of the admin creating the drop
}

export interface UpdateAdminDropInput {
  latitude?: number;
  longitude?: number;
  media_url?: string | null;
  media_type?: MediaType | null;
  drop_type?: DropType;
  reward_amount?: number;
  title?: string;
  description?: string | null;
  icon_type?: IconType;
  icon_url?: string | null;
  is_active?: boolean;
  radius?: number; // in feet (not meters)
  view_limit?: number | null;
  expires_at?: string | null;
  notification_message?: string | null;
  notification_radius_miles?: number; // 0.1 to 100 miles
}
