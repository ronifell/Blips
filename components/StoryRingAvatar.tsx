import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { getUserActiveAnnouncements } from '../lib/services/announcements';
import { logger } from '../lib/utils/logger';

interface StoryRingAvatarProps {
  userId: string;
  avatarUrl: string | null;
  size?: number;
  onPress?: () => void;
  showRing?: boolean; // Optional override to control ring visibility
  ringThickness?: number;
  ringGap?: number;
}

/**
 * StoryRingAvatar Component
 *
 * Displays a user avatar with an Instagram-style story ring when the user has active announcements.
 *
 * Features:
 * - Automatic detection of active announcements (posted within last 24 hours)
 * - Gradient ring with different colors for viewed/unviewed states
 * - Haptic feedback on tap
 * - Customizable size and ring styling
 *
 * Ring States:
 * - Active (unseen): Bright gradient (#FFD700 → #FF6B9D)
 * - Viewed: Dim gray gradient (#9CA3AF → #6B7280)
 * - No announcements: No ring (normal avatar)
 */
export default function StoryRingAvatar({
  userId,
  avatarUrl,
  size = 100,
  onPress,
  showRing,
  ringThickness = 3,
  ringGap = 3,
}: StoryRingAvatarProps) {
  const [hasActiveAnnouncements, setHasActiveAnnouncements] = useState(false);
  const [hasViewedAll, setHasViewedAll] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadAnnouncementStatus();
  }, [userId]);

  const loadAnnouncementStatus = async () => {
    try {
      setIsLoading(true);
      const announcements = await getUserActiveAnnouncements(userId);

      if (announcements.length === 0) {
        setHasActiveAnnouncements(false);
        setHasViewedAll(true);
      } else {
        setHasActiveAnnouncements(true);
        // Check if ALL announcements have been viewed
        const allViewed = announcements.every(a => a.has_viewed);
        setHasViewedAll(allViewed);
      }
    } catch (error) {
      logger.error('Error loading announcement status:', error);
      setHasActiveAnnouncements(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress?.();
  };

  const shouldShowRing = showRing !== undefined ? showRing : hasActiveAnnouncements;

  // Calculate sizes
  const ringOuterSize = size + (ringThickness + ringGap) * 2;
  const ringInnerSize = size + ringGap * 2;

  // Gradient colors based on view status
  const gradientColors = hasViewedAll
    ? ['#9CA3AF', '#6B7280'] // Dim gray for viewed
    : ['#FFD700', '#FF6B9D']; // Bright gradient for unviewed

  if (!shouldShowRing) {
    // No ring - just show the avatar
    return (
      <TouchableOpacity
        onPress={handlePress}
        activeOpacity={0.8}
        disabled={!onPress}
      >
        {avatarUrl ? (
          <Image
            source={{ uri: avatarUrl }}
            style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
            contentFit="cover"
          />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder, { width: size, height: size, borderRadius: size / 2 }]}>
            <Text style={[styles.avatarPlaceholderText, { fontSize: size / 2.5 }]}>?</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.8}
      disabled={!onPress}
    >
      <View style={[styles.container, { width: ringOuterSize, height: ringOuterSize }]}>
        {/* Gradient ring */}
        <LinearGradient
          colors={gradientColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.gradientRing,
            {
              width: ringOuterSize,
              height: ringOuterSize,
              borderRadius: ringOuterSize / 2,
            },
          ]}
        >
          {/* White/transparent gap */}
          <View
            style={[
              styles.ringInner,
              {
                width: ringInnerSize,
                height: ringInnerSize,
                borderRadius: ringInnerSize / 2,
              },
            ]}
          >
            {/* Avatar */}
            {avatarUrl ? (
              <Image
                source={{ uri: avatarUrl }}
                style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
                contentFit="cover"
              />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder, { width: size, height: size, borderRadius: size / 2 }]}>
                <Text style={[styles.avatarPlaceholderText, { fontSize: size / 2.5 }]}>?</Text>
              </View>
            )}
          </View>
        </LinearGradient>

        {/* Loading indicator */}
        {isLoading && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="small" color="#FFF" />
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  gradientRing: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  ringInner: {
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatar: {
    backgroundColor: '#E5E7EB',
  },
  avatarPlaceholder: {
    backgroundColor: '#9CA3AF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPlaceholderText: {
    color: '#FFF',
    fontWeight: 'bold',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 999,
  },
});
