import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { formatDistanceToNow } from 'date-fns';
import { Avatar } from './Avatar';
import { LinearGradient } from 'expo-linear-gradient';
import {
  colors,
  spacing,
  typography,
  borderRadius,
  shadows,
  commonStyles,
  touchTarget,
} from '@/lib/constants/theme';
import { ExplorerUser } from '@/lib/services/users';
import * as Haptics from 'expo-haptics';

interface UserProfileCardProps {
  user: ExplorerUser;
  rank?: number;
}

export const UserProfileCard: React.FC<UserProfileCardProps> = React.memo(({ user, rank }) => {
  const router = useRouter();

  const handlePress = () => {
    // Light impact haptic feedback on press
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    router.push({
      pathname: '/profile/[userId]',
      params: { userId: user.id },
    });
  };

  const formatLastActive = (timestamp: string | null) => {
    if (!timestamp) return null;

    try {
      return formatDistanceToNow(new Date(timestamp), { addSuffix: true });
    } catch (error) {
      return null;
    }
  };

  const displayName = user.display_name || user.username;
  const lastActive = formatLastActive(user.last_blip_at);

  // Get gradient colors based on rank
  const getRankGradient = (rank: number) => {
    switch (rank) {
      case 1:
        return ['#FFD700', '#FFA500']; // Gold
      case 2:
        return ['#C0C0C0', '#A8A8A8']; // Silver
      case 3:
        return ['#CD7F32', '#8B4513']; // Bronze
      case 4:
        return ['#5B7FFF', '#4169E1']; // Blue
      case 5:
        return ['#9B59B6', '#8E44AD']; // Purple
      default:
        return ['#5B7FFF', '#4169E1']; // Default blue
    }
  };

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={handlePress}
      activeOpacity={0.7}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={`View ${displayName}'s profile`}
      accessibilityHint="Double tap to open profile"
    >
      <LinearGradient
        colors={['#FFFFFF', '#F8F9FF']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientContainer}
      >
        {/* Ranking Badge for Top 5 */}
        {rank && (
          <LinearGradient
            colors={getRankGradient(rank)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.rankBadge}
          >
            <Text style={styles.rankText}>{rank}</Text>
          </LinearGradient>
        )}

        <View style={styles.container}>
          {/* Left: Avatar */}
          <View style={styles.avatarSection}>
            <View style={styles.avatarWrapper}>
              <Avatar
                uri={user.avatar_url || undefined}
                name={displayName}
                size={72}
              />
              {user.is_verified && (
                <View style={styles.verifiedBadgeOnAvatar}>
                  <Text style={styles.verifiedIconOnAvatar}>✓</Text>
                </View>
              )}
            </View>
          </View>

          {/* Right: User Info */}
          <View style={styles.infoSection}>
            {/* Name Row */}
            <View style={styles.nameRow}>
              <Text
                style={styles.displayName}
                numberOfLines={1}
                accessible={true}
                accessibilityLabel={`Display name: ${displayName}`}
              >
                {displayName}
              </Text>
            </View>

            {/* Username */}
            <Text
              style={styles.username}
              numberOfLines={1}
              accessible={true}
              accessibilityLabel={`Username: @${user.username}`}
            >
              @{user.username}
            </Text>

            {/* Stats Row */}
            <View style={styles.statsRow}>
              {/* Followers */}
              <View style={styles.statBox}>
                <Text style={styles.statValue}>{user.follower_count}</Text>
                <Text style={styles.statLabel}>Followers</Text>
              </View>

              {/* Friends */}
              <View style={styles.statBox}>
                <Text style={styles.statValue}>{user.friend_count}</Text>
                <Text style={styles.statLabel}>Friends</Text>
              </View>

              {/* Blips */}
              <View style={styles.statBox}>
                <Text style={styles.statValue}>{user.blip_count}</Text>
                <Text style={styles.statLabel}>Blips</Text>
              </View>
            </View>

            {/* Last Active */}
            {lastActive && (
              <View style={styles.lastActiveContainer}>
                <Text style={styles.lastActiveDot}>•</Text>
                <Text
                  style={styles.lastActive}
                  numberOfLines={1}
                  accessible={true}
                  accessibilityLabel={`Last active: ${lastActive}`}
                >
                  Last dropped {lastActive}
                </Text>
              </View>
            )}
          </View>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginVertical: spacing.sm,
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
    ...shadows.lg,
    minHeight: touchTarget.minSize,
  },
  gradientContainer: {
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: 'rgba(91, 127, 255, 0.1)',
  },
  container: {
    flexDirection: 'row',
    padding: spacing.lg,
  },
  avatarSection: {
    marginRight: spacing.lg,
    justifyContent: 'center',
  },
  avatarWrapper: {
    position: 'relative',
  },
  verifiedBadgeOnAvatar: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#5B7FFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  verifiedIconOnAvatar: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: typography.fontWeight.bold,
  },
  infoSection: {
    flex: 1,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  displayName: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    color: '#1A1A1A',
    flex: 1,
  },
  username: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
    color: '#666',
    marginBottom: spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  statBox: {
    alignItems: 'center',
    minWidth: 60,
  },
  statValue: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
    color: '#5B7FFF',
    marginBottom: 2,
  },
  statLabel: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
    color: '#999',
    textTransform: 'capitalize',
  },
  lastActiveContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  lastActiveDot: {
    fontSize: 8,
    color: '#999',
    marginRight: 6,
  },
  lastActive: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.regular,
    color: '#999',
    flex: 1,
  },
  rankBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.lg,
    zIndex: 10,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  rankText: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
