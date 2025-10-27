import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import { Ionicons } from '@expo/vector-icons';
import { logger } from '@/lib/utils/logger';
import { getBlockedUserIds, unblockUser } from '../../lib/services/blocks';

interface BlockedUser {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified?: boolean;
}

export default function BlockedUsersScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();

  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadBlockedUsers();
  }, []);

  const loadBlockedUsers = async () => {
    if (!user) return;

    setIsLoading(true);
    try {
      // Fetch blocked users by joining blocks with users table
      // This bypasses the users RLS policy by querying from blocks table
      const { data, error } = await supabase
        .from('blocks')
        .select(`
          blocked_id,
          users!blocks_blocked_id_fkey (
            id,
            username,
            display_name,
            avatar_url,
            is_verified
          )
        `)
        .eq('blocker_id', user.id);

      if (error) {
        logger.error('Error fetching blocked users:', error);
        Alert.alert('Error', 'Failed to load blocked users');
      } else {
        // Transform the data to match the BlockedUser interface
        const blockedUsersList = (data || [])
          .map(block => block.users)
          .filter(u => u !== null)
          .flat() as BlockedUser[];
        setBlockedUsers(blockedUsersList);
      }
    } catch (error) {
      logger.error('Error in loadBlockedUsers:', error);
      Alert.alert('Error', 'Failed to load blocked users');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUnblock = async (userId: string, username: string) => {
    Alert.alert(
      'Unblock User',
      `Are you sure you want to unblock @${username}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unblock',
          onPress: async () => {
            try {
              await unblockUser(userId);
              // Remove from local list
              setBlockedUsers(prev => prev.filter(u => u.id !== userId));
              Alert.alert('Success', `You have unblocked @${username}`);
            } catch (error) {
              logger.error('Error unblocking user:', error);
              Alert.alert('Error', 'Failed to unblock user. Please try again.');
            }
          },
        },
      ]
    );
  };

  const handleUserPress = (userId: string) => {
    router.push({
      pathname: '/profile/[userId]',
      params: { userId },
    });
  };

  const renderUserItem = ({ item }: { item: BlockedUser }) => (
    <View style={[styles.userItem, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff', borderBottomColor: isDarkMode ? '#3A3A3A' : '#F0F0F0' }]}>
      <TouchableOpacity
        style={styles.userInfo}
        onPress={() => handleUserPress(item.id)}
      >
        <View style={styles.userAvatar}>
          <Text style={styles.avatarText}>
            {(item.display_name || item.username).charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.userDetails}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.displayName, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
              {item.display_name || item.username}
            </Text>
            {item.is_verified && (
              <View style={styles.verifiedBadge}>
                <Text style={styles.verifiedText}>✓</Text>
              </View>
            )}
          </View>
          <Text style={[styles.username, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>
            @{item.username}
          </Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.unblockButton, { backgroundColor: isDarkMode ? '#3A3A3A' : '#F0F0F0' }]}
        onPress={() => handleUnblock(item.id, item.username)}
      >
        <Text style={[styles.unblockText, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Unblock</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#FFFFFF' : '#333'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Blocked Users</Text>
        <View style={styles.placeholder} />
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={[styles.loadingText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
            Loading blocked users...
          </Text>
        </View>
      ) : blockedUsers.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="hand-left-outline" size={64} color={isDarkMode ? '#3A3A3A' : '#E0E0E0'} />
          <Text style={[styles.emptyTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
            No Blocked Users
          </Text>
          <Text style={[styles.emptyText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
            You haven't blocked anyone yet.
          </Text>
        </View>
      ) : (
        <FlatList
          data={blockedUsers}
          renderItem={renderUserItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    marginRight: 40,
  },
  placeholder: {
    width: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 16,
    textAlign: 'center',
  },
  listContent: {
    paddingVertical: 8,
  },
  userItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  userAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  userDetails: {
    flex: 1,
  },
  displayName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  username: {
    fontSize: 14,
  },
  verifiedBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#1DA1F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  verifiedText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  unblockButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  unblockText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
