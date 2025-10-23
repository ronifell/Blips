import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withDelay,
  withTiming,
  interpolate,
} from 'react-native-reanimated';

interface ProfileHeaderProps {
  avatarUrl: string | null;
  displayName: string;
  username: string;
  bio: string | null;
  location?: string;
  isVerified?: boolean;
}

/**
 * Enhanced Profile Header with subtle entrance animations
 * Optimized for performance with native driver animations
 */
export default function ProfileHeader({
  avatarUrl,
  displayName,
  username,
  bio,
  location,
  isVerified = false,
}: ProfileHeaderProps) {
  // Animation values
  const avatarScale = useSharedValue(0);
  const contentOpacity = useSharedValue(0);
  const contentTranslateY = useSharedValue(20);

  useEffect(() => {
    // Staggered entrance animation
    avatarScale.value = withSpring(1, {
      damping: 15,
      stiffness: 100,
    });

    contentOpacity.value = withDelay(
      150,
      withTiming(1, { duration: 400 })
    );

    contentTranslateY.value = withDelay(
      150,
      withSpring(0, {
        damping: 20,
        stiffness: 90,
      })
    );
  }, []);

  const avatarAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(avatarScale.value, [0, 1], [0, 1]),
    transform: [
      { scale: avatarScale.value },
    ],
  }));

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [
      { translateY: contentTranslateY.value },
    ],
  }));

  return (
    <View style={styles.container}>
      {/* Gradient Background */}
      <LinearGradient
        colors={['rgba(255, 107, 157, 0.15)', 'rgba(160, 106, 107, 0.08)', 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientBackground}
      />

      {/* Avatar with entrance animation */}
      <Animated.View style={[styles.avatarContainer, avatarAnimatedStyle]}>
        {avatarUrl ? (
          <Image
            source={{ uri: avatarUrl }}
            style={styles.avatar}
            contentFit="cover"
            transition={200}
          />
        ) : (
          <View style={styles.avatarPlaceholderContainer}>
            <Text style={styles.avatarPlaceholder}>
              {displayName?.[0]?.toUpperCase() || username?.[0]?.toUpperCase() || '?'}
            </Text>
          </View>
        )}

        {/* Verified badge */}
        {isVerified && (
          <View style={styles.verifiedBadge}>
            <Text style={styles.verifiedIcon}>✓</Text>
          </View>
        )}
      </Animated.View>

      {/* Content with staggered entrance */}
      <Animated.View style={[styles.content, contentAnimatedStyle]}>
        {/* Display Name */}
        <Text style={styles.displayName} numberOfLines={1}>
          {displayName || username}
        </Text>

        {/* Username */}
        {displayName && displayName !== username && (
          <Text style={styles.username}>@{username}</Text>
        )}

        {/* Location */}
        {location && (
          <View style={styles.locationContainer}>
            <Text style={styles.locationIcon}>📍</Text>
            <Text style={styles.locationText} numberOfLines={1}>
              {location}
            </Text>
          </View>
        )}

        {/* Bio */}
        {bio && (
          <Text style={styles.bio} numberOfLines={3}>
            {bio}
          </Text>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 120,
    paddingBottom: 24,
    position: 'relative',
  },
  gradientBackground: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.6,
  },
  avatarContainer: {
    alignSelf: 'center',
    marginBottom: 20,
    position: 'relative',
  },
  avatar: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 4,
    borderColor: '#FF6B9D',
    backgroundColor: '#1A1A1A',
    // Enhanced shadow
    ...Platform.select({
      ios: {
        shadowColor: '#FF6B9D',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.4,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  avatarPlaceholderContainer: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#1A1A1A',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#FF6B9D',
    // Enhanced shadow
    ...Platform.select({
      ios: {
        shadowColor: '#FF6B9D',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.4,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  avatarPlaceholder: {
    fontSize: 42,
    color: '#FF6B9D',
    fontWeight: '700',
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#5B7FFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#0A0A0A',
    // Shadow
    ...Platform.select({
      ios: {
        shadowColor: '#5B7FFF',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.5,
        shadowRadius: 8,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  verifiedIcon: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  content: {
    alignItems: 'center',
  },
  displayName: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  username: {
    fontSize: 16,
    fontWeight: '600',
    color: '#A0A0A0',
    textAlign: 'center',
    marginBottom: 12,
    letterSpacing: 0.2,
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  locationIcon: {
    fontSize: 14,
  },
  locationText: {
    fontSize: 14,
    color: '#A0A0A0',
    fontWeight: '500',
  },
  bio: {
    fontSize: 15,
    color: '#E0E0E0',
    textAlign: 'center',
    lineHeight: 22,
    paddingHorizontal: 12,
    fontWeight: '400',
  },
});
