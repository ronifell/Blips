import { supabase } from '../lib/supabase';
import { Category, CategoryWithBlipCount, CreateCategoryInput, UpdateCategoryInput } from '../types/category';

/**
 * Fetch all categories for a user
 */
export async function getUserCategories(userId: string): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('user_id', userId)
    .order('order_index', { ascending: true });

  if (error) {
    console.error('Error fetching categories:', error);
    throw error;
  }

  return data || [];
}

/**
 * Fetch categories with blip counts for a user
 */
export async function getUserCategoriesWithCounts(userId: string): Promise<CategoryWithBlipCount[]> {
  const { data, error } = await supabase
    .from('categories')
    .select(`
      *,
      blips:blips(count)
    `)
    .eq('user_id', userId)
    .order('order_index', { ascending: true });

  if (error) {
    console.error('Error fetching categories with counts:', error);
    throw error;
  }

  // Transform the data to include blip_count
  const categories: CategoryWithBlipCount[] = (data || []).map((cat: any) => ({
    ...cat,
    blip_count: cat.blips?.[0]?.count || 0,
  }));

  return categories;
}

/**
 * Create a new category
 */
export async function createCategory(userId: string, input: CreateCategoryInput): Promise<Category> {
  const { data, error } = await supabase
    .from('categories')
    .insert({
      user_id: userId,
      ...input,
    })
    .select()
    .single();

  if (error) {
    console.error('Error creating category:', error);
    throw error;
  }

  return data;
}

/**
 * Update a category
 */
export async function updateCategory(categoryId: string, input: UpdateCategoryInput): Promise<Category> {
  const { data, error } = await supabase
    .from('categories')
    .update({
      ...input,
      updated_at: new Date().toISOString(),
    })
    .eq('id', categoryId)
    .select()
    .single();

  if (error) {
    console.error('Error updating category:', error);
    throw error;
  }

  return data;
}

/**
 * Delete a category
 */
export async function deleteCategory(categoryId: string): Promise<void> {
  const { error } = await supabase
    .from('categories')
    .delete()
    .eq('id', categoryId);

  if (error) {
    console.error('Error deleting category:', error);
    throw error;
  }
}

/**
 * Get blips for a specific category
 */
export async function getCategoryBlips(categoryId: string, userId: string) {
  const { data, error } = await supabase
    .from('blips')
    .select(`
      *,
      user:users(*)
    `)
    .eq('category_id', categoryId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching category blips:', error);
    throw error;
  }

  return data || [];
}

/**
 * Assign a blip to a category
 */
export async function assignBlipToCategory(blipId: string, categoryId: string | null): Promise<void> {
  const { error } = await supabase
    .from('blips')
    .update({ category_id: categoryId })
    .eq('id', blipId);

  if (error) {
    console.error('Error assigning blip to category:', error);
    throw error;
  }
}
