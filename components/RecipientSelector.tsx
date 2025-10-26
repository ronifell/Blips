import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Image,
  StyleSheet,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { supabase } from '../lib/supabase';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

interface User {
  id: string;
  username: string;
  display_name?: string;
  avatar_url?: string;
  allow_personalized_blips_from?: string;
}

interface RecipientSelectorProps {
  visible: boolean;
  onClose: () => void;
  onContinue: (recipientIds: string[]) => void;
  currentUserId: string;
  privacy: 'public' | 'friends_only';
}

export default function RecipientSelector({
  visible,
  onClose,
  onContinue,
  currentUserId,
  privacy,
}: RecipientSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [selectedRecipients, setSelectedRecipients] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [friends, setFriends] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'friends' | 'all'>('friends');

  useEffect(() => {
    if (visible) {
      loadFriends();
      loadUsers();
    }
  }, [visible]);

  useEffect(() => {
    if (searchQuery.trim()) {
      searchUsers();
    } else {
      loadUsers();
    }
  }, [searchQuery, activeTab]);

  const loadFriends = async () => {
    try {
      // Get list of friends (mutual follows)
      const { data, error } = await supabase.rpc('get_friends', {
        user_id: currentUserId,
      });

      if (error) throw error;

      if (data) {
        setFriends(new Set(data.map((f: any) => f.id)));
      }
    } catch (error) {
      console.error('Error loading friends:', error);
    }
  };

  const loadUsers = async () => {
    try {
      setLoading(true);

      if (activeTab === 'friends') {
        // Load only friends
        const { data, error } = await supabase.rpc('get_friends', {
          user_id: currentUserId,
        });

        if (error) throw error;

        setUsers(data || []);
      } else {
        // Get list of all users (excluding current user)
        const { data, error } = await supabase
          .from('users')
          .select('id, username, display_name, avatar_url, allow_personalized_blips_from')
          .neq('id', currentUserId)
          .limit(20)
          .order('username');

        if (error) throw error;

        setUsers(data || []);
      }
    } catch (error) {
      console.error('Error loading users:', error);
    } finally {
      setLoading(false);
    }
  };

  const searchUsers = async () => {
    try {
      setLoading(true);

      if (activeTab === 'friends') {
        // Search only within friends
        const { data, error } = await supabase.rpc('get_friends', {
          user_id: currentUserId,
        });

        if (error) throw error;

        // Filter friends by search query
        const filtered = (data || []).filter((user: User) => {
          const query = searchQuery.toLowerCase();
          return (
            user.username?.toLowerCase().includes(query) ||
            user.display_name?.toLowerCase().includes(query)
          );
        });

        setUsers(filtered);
      } else {
        // Search all users
        const { data, error } = await supabase
          .from('users')
          .select('id, username, display_name, avatar_url, allow_personalized_blips_from')
          .neq('id', currentUserId)
          .or(`username.ilike.%${searchQuery}%,display_name.ilike.%${searchQuery}%`)
          .limit(20)
          .order('username');

        if (error) throw error;

        setUsers(data || []);
      }
    } catch (error) {
      console.error('Error searching users:', error);
    } finally {
      setLoading(false);
    }
  };

  const canSendToUser = (user: User): boolean => {
    if (user.allow_personalized_blips_from === 'anyone') {
      return true;
    }
    if (user.allow_personalized_blips_from === 'friends_only') {
      return friends.has(user.id);
    }
    return false;
  };

  const toggleRecipient = async (userId: string) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {}

    const newSelected = new Set(selectedRecipients);
    if (newSelected.has(userId)) {
      newSelected.delete(userId);
    } else {
      newSelected.add(userId);
    }
    setSelectedRecipients(newSelected);
  };

  const handleContinue = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (error) {}

    onContinue(Array.from(selectedRecipients));
  };

  const handleSkip = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {}

    setSelectedRecipients(new Set());
    onContinue([]);
  };

  const handleTabChange = async (tab: 'friends' | 'all') => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {}

    setActiveTab(tab);
    setSearchQuery(''); // Clear search when switching tabs
  };

  const renderUserItem = ({ item }: { item: User }) => {
    const isSelected = selectedRecipients.has(item.id);
    const canSend = canSendToUser(item);
    const isFriend = friends.has(item.id);

    return (
      <TouchableOpacity
        style={[
          styles.userItem,
          isSelected && styles.userItemSelected,
          !canSend && styles.userItemDisabled,
        ]}
        onPress={() => canSend && toggleRecipient(item.id)}
        disabled={!canSend}
      >
        <View style={styles.userItemContent}>
          {item.avatar_url ? (
            <Image source={{ uri: item.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarPlaceholder]}>
              <Ionicons name="person" size={24} color="#666" />
            </View>
          )}

          <View style={styles.userInfo}>
            <Text style={styles.displayName} numberOfLines={1}>
              {item.display_name || item.username}
            </Text>
            <View style={styles.usernameRow}>
              <Text style={styles.username} numberOfLines={1}>
                @{item.username}
              </Text>
              {isFriend && (
                <View style={styles.friendBadge}>
                  <Text style={styles.friendBadgeText}>Friend</Text>
                </View>
              )}
            </View>
            {!canSend && (
              <Text style={styles.restrictedText}>Friends only</Text>
            )}
          </View>

          <View style={styles.checkboxContainer}>
            {canSend && (
              <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
                {isSelected && <Ionicons name="checkmark" size={20} color="#fff" />}
              </View>
            )}
            {!canSend && (
              <Ionicons name="lock-closed" size={20} color="#666" />
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.title}>Send to...</Text>
            <View style={styles.closeButton} />
          </View>

          <Text style={styles.subtitle}>
            Choose who should receive this personalized blip
          </Text>

          <View style={styles.searchContainer}>
            <Ionicons name="search" size={20} color="#999" style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search users..."
              placeholderTextColor="#999"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={20} color="#999" />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'friends' && styles.tabActive]}
              onPress={() => handleTabChange('friends')}
            >
              <Text style={[styles.tabText, activeTab === 'friends' && styles.tabTextActive]}>
                Friends
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'all' && styles.tabActive]}
              onPress={() => handleTabChange('all')}
            >
              <Text style={[styles.tabText, activeTab === 'all' && styles.tabTextActive]}>
                All Users
              </Text>
            </TouchableOpacity>
          </View>

          {selectedRecipients.size > 0 && (
            <View style={styles.selectedCountContainer}>
              <Text style={styles.selectedCount}>
                {selectedRecipients.size} recipient{selectedRecipients.size !== 1 ? 's' : ''} selected
              </Text>
            </View>
          )}

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#FF6B9D" />
            </View>
          ) : (
            <FlatList
              data={users}
              renderItem={renderUserItem}
              keyExtractor={(item) => item.id}
              style={styles.userList}
              contentContainerStyle={styles.userListContent}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>
                    {searchQuery ? 'No users found' : 'No users available'}
                  </Text>
                </View>
              }
            />
          )}

          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.skipButton}
              onPress={handleSkip}
            >
              <Text style={styles.skipButtonText}>
                {privacy === 'friends_only' ? 'Skip (Friends Only)' : 'Skip (Post Publicly)'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.continueButton,
                selectedRecipients.size === 0 && styles.continueButtonDisabled,
              ]}
              onPress={handleContinue}
              disabled={selectedRecipients.size === 0}
            >
              <Text style={styles.continueButtonText}>Continue</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
  },
  modalContent: {
    flex: 1,
    backgroundColor: '#1C1C1E',
    paddingTop: 60,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  subtitle: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2C2C2E',
    borderRadius: 12,
    marginHorizontal: 20,
    marginBottom: 16,
    paddingHorizontal: 12,
    height: 44,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#fff',
    padding: 0,
  },
  selectedCountContainer: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: '#2C2C2E',
    marginHorizontal: 20,
    marginBottom: 12,
    borderRadius: 8,
  },
  selectedCount: {
    fontSize: 14,
    color: '#FF6B9D',
    fontWeight: '600',
    textAlign: 'center',
  },
  userList: {
    flex: 1,
  },
  userListContent: {
    paddingHorizontal: 20,
  },
  userItem: {
    marginBottom: 12,
    backgroundColor: '#2C2C2E',
    borderRadius: 12,
    padding: 12,
  },
  userItemSelected: {
    backgroundColor: '#FF6B9D20',
    borderWidth: 2,
    borderColor: '#FF6B9D',
  },
  userItemDisabled: {
    opacity: 0.5,
  },
  userItemContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginRight: 12,
  },
  avatarPlaceholder: {
    backgroundColor: '#3C3C3E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userInfo: {
    flex: 1,
  },
  displayName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 2,
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  username: {
    fontSize: 14,
    color: '#999',
  },
  friendBadge: {
    backgroundColor: '#FF6B9D30',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  friendBadgeText: {
    fontSize: 10,
    color: '#FF6B9D',
    fontWeight: '600',
  },
  restrictedText: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  checkboxContainer: {
    marginLeft: 12,
  },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#666',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: {
    backgroundColor: '#FF6B9D',
    borderColor: '#FF6B9D',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#666',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    padding: 20,
    paddingBottom: 40,
    backgroundColor: '#1C1C1E',
    borderTopWidth: 1,
    borderTopColor: '#2C2C2E',
  },
  skipButton: {
    flex: 1,
    backgroundColor: '#2C2C2E',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  continueButton: {
    flex: 1,
    backgroundColor: '#FF6B9D',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueButtonDisabled: {
    opacity: 0.5,
  },
  continueButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: '#2C2C2E',
    borderRadius: 10,
    padding: 4,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  tabActive: {
    backgroundColor: '#FF6B9D',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#999',
  },
  tabTextActive: {
    color: '#fff',
  },
});
