import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  getTrendingUsers,
  ExplorerUser,
} from '@/lib/services/users';
import { UserProfileCard } from '@/components/UserProfileCard';
import { EmptyState } from '@/components/EmptyState';
import {
  colors,
  spacing,
  typography,
  borderRadius,
  shadows,
  commonStyles,
} from '@/lib/constants/theme';
import { logger } from '@/lib/utils/logger';
import * as Haptics from 'expo-haptics';

export default function ExplorerScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [users, setUsers] = useState<ExplorerUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Load users on mount
  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      setIsLoading(true);
      const explorerUsers = await getTrendingUsers(30);
      setUsers(explorerUsers);
    } catch (error) {
      logger.error('Error loading explorer users:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefresh = useCallback(async () => {
    // Selection haptic feedback for refresh
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }

    setIsRefreshing(true);
    try {
      await loadUsers();
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const renderUserCard = ({ item, index }: { item: ExplorerUser; index: number }) => (
    <UserProfileCard user={item} rank={index < 5 ? index + 1 : undefined} />
  );

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      <View style={styles.headerContent}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={28} color="#5B7FFF" />
        </TouchableOpacity>
        <View style={styles.titleContainer}>
          <Ionicons name="trending-up" size={28} color="#5B7FFF" style={styles.titleIcon} />
          <Text style={styles.headerTitle}>
            Discover Trending{'\n'}
            <Text style={styles.headerTitleAccent}>blippers</Text> near you
          </Text>
        </View>
        <TouchableOpacity
          style={styles.refreshButton}
          onPress={handleRefresh}
          disabled={isRefreshing}
          activeOpacity={0.7}
        >
          <Ionicons
            name="sync-circle"
            size={36}
            color={isRefreshing ? '#999' : '#5B7FFF'}
          />
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderEmptyState = () => {
    if (isLoading) return null;

    return (
      <EmptyState
        icon="🌍"
        title="No trending users"
        description="Check back later to discover trending blippers"
      />
    );
  };

  if (isLoading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading users...</Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top },
      ]}
    >
      {/* Header */}
      {renderHeader()}

      {/* User List */}
      <FlatList
        data={users}
        renderItem={renderUserCard}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={renderEmptyState}
        accessible={true}
        accessibilityLabel="Trending users list"
        accessibilityRole="list"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.backgroundSecondary,
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerContainer: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    padding: spacing.sm,
    marginRight: spacing.sm,
  },
  titleContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleIcon: {
    marginRight: spacing.sm,
  },
  headerTitle: {
    flex: 1,
    fontSize: typography.fontSize.xxl,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
    lineHeight: 28,
  },
  headerTitleAccent: {
    color: '#5B7FFF',
    fontSize: typography.fontSize.xxl,
    fontWeight: typography.fontWeight.bold,
  },
  refreshButton: {
    marginLeft: spacing.md,
  },
  listContent: {
    paddingTop: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  loadingText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    color: colors.textSecondary,
    marginTop: spacing.md,
  },
});
