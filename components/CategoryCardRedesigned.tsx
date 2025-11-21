import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { CategoryWithBlipCount } from '../types/category';
import { getCategoryGradient } from '../lib/constants/categoryColors';

interface CategoryCardProps {
  category: CategoryWithBlipCount;
  onPress: () => void;
  onOpenInMap: () => void;
  onDelete?: () => void;
  onEdit?: () => void;
  index?: number;
}

const CategoryCardRedesigned = React.memo(function CategoryCardRedesigned({
  category,
  onPress,
  onOpenInMap,
  onDelete,
  onEdit,
  index = 0,
}: CategoryCardProps) {
  const isLocked = category.is_locked === true;

  // Animation values using standard Animated
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const pressAnim = useRef(new Animated.Value(0)).current;

  // Entrance animation on mount
  useEffect(() => {
    const delay = index * 80;
    const timer = setTimeout(() => {
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 100,
        friction: 15,
        useNativeDriver: true,
      }).start();
    }, delay);

    return () => clearTimeout(timer);
  }, [index]);

  const handlePressIn = () => {
    if (!isLocked) {
      Animated.timing(pressAnim, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }).start();
      if (Platform.OS === 'ios') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    }
  };

  const handlePressOut = () => {
    Animated.spring(pressAnim, {
      toValue: 0,
      tension: 300,
      friction: 12,
      useNativeDriver: true,
    }).start();
  };

  const handlePress = () => {
    if (!isLocked) {
      if (Platform.OS === 'ios') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
      onPress();
    }
  };

  const handleMapPress = (e: any) => {
    e.stopPropagation();
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onOpenInMap();
  };

  const handleDeletePress = (e: any) => {
    e.stopPropagation();
    if (Platform.OS === 'ios') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
    if (onDelete) {
      onDelete();
    }
  };

  const handleEditPress = (e: any) => {
    e.stopPropagation();
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    if (onEdit) {
      onEdit();
    }
  };

  const [primaryColor, secondaryColor] = getCategoryGradient(category.color);

  // Interpolate animations
  const opacity = scaleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  const scale = scaleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1],
  });

  const translateY = scaleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [20, 0],
  });

  const pressScale = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.96],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        isLocked && styles.lockedContainer,
        {
          opacity,
          transform: [
            { scale: Animated.multiply(scale, pressScale) },
            { translateY },
          ],
        },
      ]}
    >
      <TouchableOpacity
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        activeOpacity={1}
        disabled={isLocked}
        style={{ flex: 1 }}
      >
        <LinearGradient
          colors={[primaryColor, secondaryColor]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1.2, y: 1.2 }}
          style={styles.gradient}
        >
          <View style={styles.textureOverlay} />
          <View style={[styles.accentBorder, { borderColor: secondaryColor }]} />

          <View style={[styles.content, isLocked && styles.lockedContent]}>
            {isLocked && (
              <View style={styles.lockOverlay}>
                <View style={styles.lockIconContainer}>
                  <Ionicons name="lock-closed" size={28} color="rgba(255,255,255,0.95)" />
                </View>
                <Text style={styles.lockText}>Private</Text>
              </View>
            )}

            {onEdit && !isLocked && (
              <TouchableOpacity
                style={styles.editButton}
                onPress={handleEditPress}
                activeOpacity={0.6}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <View style={styles.editButtonBackground}>
                  <Ionicons name="pencil" size={12} color="#fff" />
                </View>
              </TouchableOpacity>
            )}

            {onDelete && !isLocked && (
              <TouchableOpacity
                style={styles.deleteButton}
                onPress={handleDeletePress}
                activeOpacity={0.6}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <View style={styles.deleteButtonBackground}>
                  <Ionicons name="close" size={14} color="#fff" />
                </View>
              </TouchableOpacity>
            )}

            <View style={styles.header}>
              <Text style={[styles.name, isLocked && styles.lockedText]} numberOfLines={2}>
                {category.name}
              </Text>
            </View>

            <View style={styles.statsRow}>
              <View style={styles.countContainer}>
                <View style={styles.iconCircle}>
                  <Ionicons
                    name="location"
                    size={12}
                    color={isLocked ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.95)'}
                  />
                </View>
                <Text style={[styles.count, isLocked && styles.lockedText]}>
                  {isLocked ? '—' : category.blip_count}
                </Text>
                <Text style={[styles.countLabel, isLocked && styles.lockedText]}>
                  {isLocked ? 'blips' : category.blip_count === 1 ? 'blip' : 'blips'}
                </Text>
              </View>
            </View>

            {!isLocked && <View style={styles.divider} />}

            {!isLocked && (
              <TouchableOpacity
                style={styles.mapButton}
                onPress={handleMapPress}
                activeOpacity={0.7}
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              >
                <Ionicons name="map-outline" size={13} color="rgba(255,255,255,0.95)" />
                <Text style={styles.mapButtonText}>View on Map</Text>
              </TouchableOpacity>
            )}
          </View>
        </LinearGradient>
      </TouchableOpacity>
    </Animated.View>
  );
});

export default CategoryCardRedesigned;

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
    opacity: 0.65,
  },
  gradient: {
    flex: 1,
    padding: 14,
    position: 'relative',
  },
  textureOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
    opacity: 0.4,
  },
  accentBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    opacity: 0.6,
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    zIndex: 2,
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
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    zIndex: 10,
    borderRadius: 12,
  },
  lockIconContainer: {
    marginBottom: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 24,
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  lockText: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.95)',
    textAlign: 'center',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  lockedText: {
    opacity: 0.5,
  },
  editButton: {
    position: 'absolute',
    top: 28,
    right: 0,
    zIndex: 15,
    padding: 4,
  },
  editButtonBackground: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  deleteButton: {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 15,
    padding: 4,
  },
  deleteButtonBackground: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minHeight: 44,
  },
  name: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.98)',
    lineHeight: 22,
    letterSpacing: 0.2,
    textShadowColor: 'rgba(0, 0, 0, 0.2)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  statsRow: {
    marginTop: 4,
  },
  countContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  count: {
    fontSize: 18,
    fontWeight: '800',
    color: 'rgba(255, 255, 255, 0.98)',
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0, 0, 0, 0.2)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  countLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
    letterSpacing: 0.2,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    marginVertical: 10,
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  mapButtonText: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.95)',
    letterSpacing: 0.3,
  },
});
