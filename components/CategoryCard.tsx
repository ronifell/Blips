import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { CategoryWithBlipCount } from '../types/category';
import { getCategoryGradient } from '../lib/constants/categoryColors';

interface CategoryCardProps {
  category: CategoryWithBlipCount;
  onPress: () => void;
  onOpenInMap: () => void;
  onDelete?: () => void;
  index?: number;
}

const CategoryCard = React.memo(function CategoryCard({ category, onPress, onOpenInMap, onDelete, index = 0 }: CategoryCardProps) {
  const isLocked = category.is_locked === true;

  // Get professional gradient colors (auto-migrates old pastel colors)
  const [primaryColor, secondaryColor] = getCategoryGradient(category.color);

  return (
    <TouchableOpacity
      style={[styles.container, isLocked && styles.lockedContainer]}
      onPress={isLocked ? undefined : onPress}
      activeOpacity={isLocked ? 1 : 0.8}
      disabled={isLocked}
    >
      <LinearGradient
        colors={[primaryColor, secondaryColor]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1.2, y: 1.2 }}
        style={styles.gradient}
      >
        <View style={[styles.content, isLocked && styles.lockedContent]}>
          {/* Lock icon overlay - center */}
          {isLocked && (
            <View style={styles.lockOverlay}>
              <View style={styles.lockIconContainer}>
                <Ionicons name="lock-closed" size={32} color="#fff" />
              </View>
              <Text style={styles.lockText}>Private</Text>
            </View>
          )}

          {/* Delete button - top right */}
          {onDelete && !isLocked && (
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="close-circle" size={18} color="#fff" />
            </TouchableOpacity>
          )}

          {/* Category Header */}
          <View style={styles.header}>
            <Text style={[styles.name, isLocked && styles.lockedText]} numberOfLines={2}>
              {category.name}
            </Text>
          </View>

          {/* Blip Count */}
          <View style={styles.countContainer}>
            <Ionicons name="location" size={14} color={isLocked ? 'rgba(255,255,255,0.5)' : '#fff'} />
            <Text style={[styles.count, isLocked && styles.lockedText]}>
              {isLocked ? '—' : `${category.blip_count} blips`}
            </Text>
          </View>

          {/* Open in Map Button */}
          {!isLocked && (
            <TouchableOpacity
              style={styles.mapButton}
              onPress={(e) => {
                e.stopPropagation();
                onOpenInMap();
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="map-outline" size={12} color="#fff" />
              <Text style={styles.mapButtonText}>Open in Map</Text>
            </TouchableOpacity>
          )}
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
});

export default CategoryCard;

// Helper function to adjust color brightness
function adjustColorBrightness(hex: string, percent: number): string {
  // Remove the # if present
  hex = hex.replace('#', '');

  // Parse the hex color
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);

  // Calculate new values
  const newR = Math.max(0, Math.min(255, r + (r * percent / 100)));
  const newG = Math.max(0, Math.min(255, g + (g * percent / 100)));
  const newB = Math.max(0, Math.min(255, b + (b * percent / 100)));

  // Convert back to hex
  return `#${Math.round(newR).toString(16).padStart(2, '0')}${Math.round(newG).toString(16).padStart(2, '0')}${Math.round(newB).toString(16).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  container: {
    width: 158,
    height: 158,
    marginRight: 14,
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  lockedContainer: {
    opacity: 0.7,
  },
  gradient: {
    flex: 1,
    padding: 12,
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
  },
  lockedContent: {
    position: 'relative',
  },
  lockOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    zIndex: 5,
  },
  lockIconContainer: {
    marginBottom: 4,
  },
  lockText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff',
    textAlign: 'center',
  },
  lockedText: {
    opacity: 0.5,
  },
  deleteButton: {
    position: 'absolute',
    top: 4,
    right: 4,
    zIndex: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  icon: {
    fontSize: 32,
  },
  name: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  countContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  count: {
    fontSize: 11,
    fontWeight: '600',
    color: '#fff',
    opacity: 0.9,
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  mapButtonText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#fff',
  },
});
