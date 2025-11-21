import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/contexts/AuthContext';
import { useDarkMode } from '../lib/contexts/DarkModeContext';
import { logger } from '@/lib/utils/logger';
import { getAllBlockedUserIds } from '../lib/services/blocks';

interface UserResult {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  is_verified?: boolean;
}

export default function PeopleSearchScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [suggestedUsers, setSuggestedUsers] = useState<UserResult[]>([]);
  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Cache blocked users on mount
  useEffect(() => {
    loadBlockedUsers();
    loadSuggestedUsers();
  }, []);

  // Debounced search
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (searchQuery.trim().length > 0) {
      searchTimeoutRef.current = setTimeout(() => {
        searchUsers(searchQuery);
      }, 300); // 300ms debounce
    } else {
      setSearchResults([]);
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchQuery]);

  const loadBlockedUsers = async () => {
    try {
      const blockedIds = await getAllBlockedUserIds();
      setBlockedUserIds(blockedIds);
    } catch (error) {
      logger.error('Error loading blocked users:', error);
    }
  };

  const loadSuggestedUsers = async () => {
    try {
      // Load some random users or popular users as suggestions
      const { data } = await supabase
        .from('users')
        .select('id, username, display_name, avatar_url, bio, is_verified')
        .neq('id', user?.id || '')
        .limit(10);

      if (data) {
        // Filter out blocked users
        const filteredData = data.filter(u => !blockedUserIds.has(u.id));
        setSuggestedUsers(filteredData);
      }
    } catch (error) {
      logger.error('Error loading suggested users:', error);
    }
  };

  const searchUsers = async (query: string) => {
    setIsSearching(true);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, display_name, avatar_url, bio, is_verified')
        .or(`username.ilike.%${query}%,display_name.ilike.%${query}%`)
        .neq('id', user?.id || '')
        .limit(20);

      if (error) {
        logger.error('Error searching users:', error);
        return;
      }

      // Filter out blocked users (use cached blockedUserIds)
      const filteredData = (data || []).filter(u => !blockedUserIds.has(u.id));
      setSearchResults(filteredData);
    } catch (error) {
      logger.error('Error in searchUsers:', error);
    } finally {
      setIsSearching(false);
    }
  };

  const renderUserItem = ({ item }: { item: UserResult }) => (
    <TouchableOpacity
      style={[
        styles.userItem,
        {
          backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
          borderBottomColor: isDarkMode ? '#3A3A3A' : '#F0F0F0'
        }
      ]}
      onPress={() =>
        router.push({
          pathname: '/profile/[userId]',
          params: { userId: item.id },
        })
      }
    >
      <View style={styles.userAvatar}>
        {item.avatar_url ? (
          <Image source={{ uri: item.avatar_url }} style={styles.avatarImage} />
        ) : (
          <Text style={styles.avatarText}>
            {(item.display_name || item.username).charAt(0).toUpperCase()}
          </Text>
        )}
      </View>
      <View style={styles.userInfo}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[styles.displayName, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
            {item.display_name || item.username}
          </Text>
          {item.is_verified && (
            <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#1DA1F2', justifyContent: 'center', alignItems: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: 'bold' }}>✓</Text>
            </View>
          )}
        </View>
        <Text style={[styles.username, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>
          @{item.username}
        </Text>
        {item.bio && (
          <Text style={[styles.bio, { color: isDarkMode ? '#A0A0A0' : '#666' }]} numberOfLines={1}>
            {item.bio}
          </Text>
        )}
      </View>
      <Text style={[styles.chevron, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>›</Text>
    </TouchableOpacity>
  );

  const displayUsers = searchQuery.trim().length > 0 ? searchResults : suggestedUsers;

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={[styles.backIcon, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>←</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Search People</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Search Bar */}
      <View style={[styles.searchContainer, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <View style={[styles.searchBar, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F0F0F0' }]}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            style={[styles.searchInput, { color: isDarkMode ? '#FFFFFF' : '#333' }]}
            placeholder="Search by name or username"
            placeholderTextColor={isDarkMode ? '#666' : '#999'}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus={true}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Text style={[styles.clearIcon, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Results/Suggestions */}
      <View style={styles.content}>
        {searchQuery.trim().length === 0 && (
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>SUGGESTED PEOPLE</Text>
        )}

        {isSearching ? (
          <ActivityIndicator style={styles.loader} size="large" color="#FF6B9D" />
        ) : displayUsers.length === 0 ? (
          <Text style={[styles.emptyText, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>
            {searchQuery.trim().length > 0 ? 'No users found' : 'No suggestions available'}
          </Text>
        ) : (
          <FlatList
            data={displayUsers}
            renderItem={renderUserItem}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 12,
    backgroundColor: '#fff',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  backIcon: {
    fontSize: 24,
    color: '#333',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  placeholder: {
    width: 40,
  },
  searchContainer: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F0F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
  },
  searchIcon: {
    fontSize: 18,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#333',
  },
  clearIcon: {
    fontSize: 20,
    color: '#999',
    padding: 4,
  },
  content: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#999',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  listContent: {
    paddingBottom: 20,
  },
  userItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  userAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  userInfo: {
    flex: 1,
  },
  displayName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  username: {
    fontSize: 14,
    color: '#999',
    marginBottom: 2,
  },
  bio: {
    fontSize: 13,
    color: '#666',
  },
  chevron: {
    fontSize: 24,
    color: '#999',
  },
  loader: {
    marginTop: 40,
  },
  emptyText: {
    textAlign: 'center',
    color: '#999',
    fontSize: 14,
    marginTop: 40,
  },
});
