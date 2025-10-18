export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  icon?: string;
  description?: string;
  order_index: number;
  created_at: string;
  updated_at: string;
}

export interface CategoryWithBlipCount extends Category {
  blip_count: number;
  is_locked?: boolean; // True when category is locked due to privacy settings
}

export type CreateCategoryInput = Omit<Category, 'id' | 'created_at' | 'updated_at' | 'user_id'>;
export type UpdateCategoryInput = Partial<CreateCategoryInput>;
