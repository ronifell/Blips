/**
 * Professional Category Color System for Blips
 *
 * Design Philosophy:
 * - Deep, rich tones that feel premium and professional
 * - Inspired by modern business/productivity apps (Notion, Linear, Arc)
 * - Maintains personality without being cartoony
 * - Strong contrast for accessibility
 * - Gradient-ready pairs for depth and dimension
 */

export interface CategoryColorScheme {
  primary: string;
  secondary: string;
  accent: string;
  name: string;
  description: string;
}

/**
 * Professional color palette with rich, deep tones
 * Each color has a primary, secondary (for gradients), and accent
 */
export const CATEGORY_COLORS: CategoryColorScheme[] = [
  // Deep Ocean - Professional blue with depth
  {
    primary: '#0F4C81',
    secondary: '#1A5F9E',
    accent: '#2E7BB4',
    name: 'Deep Ocean',
    description: 'Professional blue, trustworthy and calm'
  },
  // Ember - Warm professional red/orange
  {
    primary: '#C44536',
    secondary: '#D8573E',
    accent: '#E66A46',
    name: 'Ember',
    description: 'Confident warmth, energetic but refined'
  },
  // Forest - Rich green with authority
  {
    primary: '#2D5016',
    secondary: '#3D6B1F',
    accent: '#4D8527',
    name: 'Forest',
    description: 'Natural growth, stability and balance'
  },
  // Midnight - Deep purple/indigo
  {
    primary: '#3E2C6E',
    secondary: '#4F3A84',
    accent: '#5F489A',
    name: 'Midnight',
    description: 'Creative sophistication, premium feel'
  },
  // Slate - Modern charcoal
  {
    primary: '#2C3E50',
    secondary: '#34495E',
    accent: '#455A6D',
    name: 'Slate',
    description: 'Timeless neutrality, clean and modern'
  },
  // Amber - Rich golden tone
  {
    primary: '#B8860B',
    secondary: '#D4A017',
    accent: '#E5B52F',
    name: 'Amber',
    description: 'Valuable and warm, attention-grabbing'
  },
  // Crimson - Deep burgundy
  {
    primary: '#7C2529',
    secondary: '#932F33',
    accent: '#AA393D',
    name: 'Crimson',
    description: 'Bold confidence, executive presence'
  },
  // Teal - Professional cyan
  {
    primary: '#0D5C63',
    secondary: '#17747C',
    accent: '#218C95',
    name: 'Teal',
    description: 'Modern tech, fresh and intelligent'
  },
  // Plum - Rich purple
  {
    primary: '#6B2C5E',
    secondary: '#7E3A71',
    accent: '#914884',
    name: 'Plum',
    description: 'Luxury and creativity, distinctive'
  },
  // Bronze - Warm metallic
  {
    primary: '#8B5A2B',
    secondary: '#A06E38',
    accent: '#B58245',
    name: 'Bronze',
    description: 'Established quality, traditional yet modern'
  },
  // Steel - Cool blue-grey
  {
    primary: '#3F5765',
    secondary: '#4F6B7C',
    accent: '#5F7F93',
    name: 'Steel',
    description: 'Industrial strength, reliable and sturdy'
  },
  // Emerald - Rich green
  {
    primary: '#0E6245',
    secondary: '#137853',
    accent: '#188E61',
    name: 'Emerald',
    description: 'Premium vitality, prosperous and refined'
  },
  // Indigo - Deep blue-purple
  {
    primary: '#2E4057',
    secondary: '#3D5269',
    accent: '#4C647B',
    name: 'Indigo',
    description: 'Intellectual depth, sophisticated focus'
  },
  // Rust - Terracotta orange
  {
    primary: '#A0522D',
    secondary: '#B8633A',
    accent: '#D07447',
    name: 'Rust',
    description: 'Earthy confidence, grounded energy'
  },
  // Sapphire - Royal blue
  {
    primary: '#0F3D5C',
    secondary: '#154F72',
    accent: '#1B6188',
    name: 'Sapphire',
    description: 'Executive premium, authoritative blue'
  },
  // Charcoal - Dark sophisticated grey
  {
    primary: '#36454F',
    secondary: '#465562',
    accent: '#566575',
    name: 'Charcoal',
    description: 'Minimalist elegance, pure professionalism'
  },
];

/**
 * Blips brand gradient - used for special UI elements
 */
export const BLIPS_BRAND_GRADIENT = {
  primary: '#FF6B9D',
  secondary: '#FFA06B',
  name: 'Blips Signature'
};

/**
 * Get random category color (excluding previously used colors)
 */
export function getRandomCategoryColor(excludeColors: string[] = []): CategoryColorScheme {
  const availableColors = CATEGORY_COLORS.filter(
    color => !excludeColors.includes(color.primary)
  );

  if (availableColors.length === 0) {
    return CATEGORY_COLORS[Math.floor(Math.random() * CATEGORY_COLORS.length)];
  }

  return availableColors[Math.floor(Math.random() * availableColors.length)];
}

/**
 * Convert old pastel colors to new professional colors
 * This helps migrate existing categories
 */
export function migratePastelToProColor(pastelColor: string): string {
  // Normalize the color format (handle both uppercase and lowercase)
  const normalized = pastelColor.toUpperCase();

  const pastelMap: Record<string, string> = {
    '#2DD4BF': CATEGORY_COLORS[7].primary, // Teal -> Professional Teal
    '#FF6B9D': CATEGORY_COLORS[1].primary, // Pink -> Ember
    '#FFA06B': CATEGORY_COLORS[13].primary, // Orange -> Rust
    '#9B59B6': CATEGORY_COLORS[3].primary, // Purple -> Midnight
    '#3498DB': CATEGORY_COLORS[0].primary, // Blue -> Deep Ocean
    '#E74C3C': CATEGORY_COLORS[6].primary, // Red -> Crimson
    '#F1C40F': CATEGORY_COLORS[5].primary, // Yellow -> Amber
    '#2ECC71': CATEGORY_COLORS[2].primary, // Green -> Forest
    '#FF5722': CATEGORY_COLORS[1].primary, // Orange-red -> Ember
    '#795548': CATEGORY_COLORS[9].primary, // Brown -> Bronze
  };

  // Check if we have a direct mapping
  if (pastelMap[normalized]) {
    return pastelMap[normalized];
  }

  // For unmapped colors, use a hash to consistently map to a professional color
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) - hash) + normalized.charCodeAt(i);
    hash = hash & hash; // Convert to 32bit integer
  }
  const index = Math.abs(hash) % CATEGORY_COLORS.length;
  return CATEGORY_COLORS[index].primary;
}

/**
 * Get gradient colors for LinearGradient component
 * Automatically migrates old pastel colors to new professional colors
 */
export function getCategoryGradient(primaryColor: string): [string, string] {
  const colorScheme = CATEGORY_COLORS.find(c => c.primary === primaryColor);

  if (colorScheme) {
    return [colorScheme.primary, colorScheme.secondary];
  }

  // If not found, migrate old pastel colors to new professional colors
  const migratedColor = migratePastelToProColor(primaryColor);
  const migratedScheme = CATEGORY_COLORS.find(c => c.primary === migratedColor);

  if (migratedScheme) {
    return [migratedScheme.primary, migratedScheme.secondary];
  }

  // Final fallback: create a slightly darker version
  return [primaryColor, adjustColorBrightness(primaryColor, -15)];
}

/**
 * Darken a hex color by a percentage
 */
function adjustColorBrightness(hex: string, percent: number): string {
  hex = hex.replace('#', '');

  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);

  const newR = Math.max(0, Math.min(255, r + (r * percent / 100)));
  const newG = Math.max(0, Math.min(255, g + (g * percent / 100)));
  const newB = Math.max(0, Math.min(255, b + (b * percent / 100)));

  return `#${Math.round(newR).toString(16).padStart(2, '0')}${Math.round(newG).toString(16).padStart(2, '0')}${Math.round(newB).toString(16).padStart(2, '0')}`;
}
