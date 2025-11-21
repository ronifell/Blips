import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/contexts/AuthContext';
import { useDarkMode } from '../lib/contexts/DarkModeContext';
import { Ionicons } from '@expo/vector-icons';
import { logger } from '@/lib/utils/logger';
import { EmptyState } from '@/components/EmptyState';
import StoryRingAvatar from '@/components/StoryRingAvatar';

interface Friend {
  id: string;
  username: string;
  avatar_url: string | null;
  is_verified?: boolean;
}

export default function FriendsListScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();
  const userId = (params.userId as string) || user?.id;

  const [friends, setFriends] = useState<Friend[]>([]);
  const [filteredFriends, setFilteredFriends] = useState<Friend[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    loadFriends();
  }, [userId]);

  useEffect(() => {
    if (searchQuery.trim() === '') {
      setFilteredFriends(friends);
    } else {
      const filtered = friends.filter(friend =>
        friend.username.toLowerCase().includes(searchQuery.toLowerCase())
      );
      setFilteredFriends(filtered);
    }
  }, [searchQuery, friends]);

  const loadFriends = async () => {
    if (!userId) return;

    try {
      setIsLoading(true);
      setLoadError(null);

      // Batch query: Get both following and followers in parallel
      const [followingResult, followersResult] = await Promise.all([
        supabase
          .from('followers')
          .select('following_id')
          .eq('follower_id', userId),
        supabase
          .from('followers')
          .select('follower_id')
          .eq('following_id', userId)
      ]);

      if (followingResult.error) {
        throw followingResult.error;
      }

      if (followersResult.error) {
        throw followersResult.error;
      }

      const following = followingResult.data;
      const followersData = followersResult.data;

      if (!following || !followersData || following.length === 0 || followersData.length === 0) {
        setFriends([]);
        setFilteredFriends([]);
        setIsLoading(false);
        return;
      }

      // Find mutual follows (friends = people you follow who also follow you back)
      const followingIds = new Set(following.map(f => f.following_id));
      const followerIds = followersData.map(f => f.follower_id);
      const friendIds = followerIds.filter(id => followingIds.has(id));

      if (friendIds.length === 0) {
        setFriends([]);
        setFilteredFriends([]);
        setIsLoading(false);
        return;
      }

      // Get friend details
      const { data: friendsData, error: friendsError } = await supabase
        .from('users')
        .select('id, username, avatar_url, is_verified')
        .in('id', friendIds);

      if (friendsError) {
        throw friendsError;
      }

      setFriends(friendsData || []);
      setFilteredFriends(friendsData || []);
    } catch (error) {
      logger.error('Error loading friends:', error);
      setLoadError('Failed to load friends. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const renderFriend = ({ item }: { item: Friend }) => (
    <TouchableOpacity
      style={[
        styles.friendItem,
        { borderBottomColor: isDarkMode ? '#3A3A3A' : '#f0f0f0' }
      ]}
      onPress={() => router.push({
        pathname: '/profile/[userId]',
        params: { userId: item.id }
      })}
    >
      <StoryRingAvatar
        userId={item.id}
        avatarUrl={item.avatar_url}
        size={50}
        ringThickness={2.5}
        ringGap={2}
        onPress={() => router.push({
          pathname: '/profile/[userId]',
          params: { userId: item.id }
        })}
      />
      <View style={styles.friendInfo}>
        <Text style={[styles.friendUsername, { color: isDarkMode ? '#FFFFFF' : '#000' }]}>
          @{item.username}
        </Text>
        {item.is_verified && (
          <Ionicons name="checkmark-circle" size={16} color="#1DA1F2" style={styles.verifiedBadge} />
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#fff' }]}>
      {/* Header */}
      <View style={[
        styles.header,
        {
          backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
          borderBottomColor: isDarkMode ? '#3A3A3A' : '#f0f0f0'
        }
      ]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#FFFFFF' : '#000'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#000' }]}>Friends</Text>
        <View style={styles.headerPlaceholder} />
      </View>

      {/* Search Bar */}
      <View style={[
        styles.searchContainer,
        { backgroundColor: isDarkMode ? '#2A2A2A' : '#f5f5f5' }
      ]}>
        <Ionicons name="search" size={20} color={isDarkMode ? '#B0B0B0' : '#999'} style={styles.searchIcon} />
        <TextInput
          style={[styles.searchInput, { color: isDarkMode ? '#FFFFFF' : '#000' }]}
          placeholder="Search friends..."
          placeholderTextColor={isDarkMode ? '#666' : '#999'}
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={20} color={isDarkMode ? '#B0B0B0' : '#999'} />
          </TouchableOpacity>
        )}
      </View>

      {/* Friends List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={[styles.loadingText, { color: isDarkMode ? '#E0E0E0' : '#666' }]}>
            Loading friends...
          </Text>
        </View>
      ) : loadError ? (
        <EmptyState
          icon="⚠️"
          title="Failed to Load Friends"
          description={loadError}
          actionLabel="Retry"
          onActionPress={loadFriends}
          style={styles.emptyState}
        />
      ) : filteredFriends.length === 0 ? (
        <EmptyState
          icon={searchQuery ? "🔍" : "👥"}
          title={searchQuery ? "No friends found" : "No friends yet"}
          description={searchQuery ? "Try a different search term" : "Start adding friends to see them here"}
          style={styles.emptyState}
        />
      ) : (
        <FlatList
          data={filteredFriends}
          renderItem={renderFriend}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
  },
  headerPlaceholder: {
    width: 40,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    marginHorizontal: 16,
    marginVertical: 16,
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 16,
    color: '#000',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  emptyState: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
  },
  friendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  friendAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginRight: 12,
    overflow: 'hidden',
  },
  friendAvatarImage: {
    width: '100%',
    height: '100%',
  },
  friendAvatarPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  friendAvatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  friendInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  friendUsername: {
    fontSize: 16,
    color: '#000',
    fontWeight: '500',
  },
  verifiedBadge: {
    marginLeft: 2,
  },
});
