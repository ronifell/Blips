import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/contexts/AuthContext';
import { logger } from '@/lib/utils/logger';

interface FriendRequest {
  id: string;
  sender_id: string;
  created_at: string;
  sender: {
    username: string;
    avatar_url: string | null;
  };
}

export default function FriendRequestsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);

  useEffect(() => {
    loadFriendRequests();
  }, []);

  const loadFriendRequests = async () => {
    if (!user) return;

    const { data, error } = await supabase
      .from('friend_requests')
      .select(`
        id,
        sender_id,
        created_at,
        users!friend_requests_sender_id_fkey (username, avatar_url)
      `)
      .eq('receiver_id', user.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error loading friend requests:', error);
      return;
    }

    const formattedRequests = data.map((req: any) => ({
      id: req.id,
      sender_id: req.sender_id,
      created_at: req.created_at,
      sender: req.users,
    }));

    setFriendRequests(formattedRequests);
  };

  const handleAccept = async (requestId: string, senderId: string) => {
    if (!user) return;

    try {
      // Update request status to accepted
      const { error: updateError } = await supabase
        .from('friend_requests')
        .update({ status: 'accepted' })
        .eq('id', requestId);

      if (updateError) throw updateError;

      // Auto-follow: Both users follow each other when they become friends
      // Add follower relationship (user follows sender)
      await supabase
        .from('followers')
        .insert({
          follower_id: user.id,
          following_id: senderId,
        })
        .then(({ error }) => {
          if (error && error.code !== '23505') { // Ignore duplicate key errors
            logger.error('Error creating follower relationship (user->sender):', error);
          }
        });

      // Add follower relationship (sender follows user)
      await supabase
        .from('followers')
        .insert({
          follower_id: senderId,
          following_id: user.id,
        })
        .then(({ error }) => {
          if (error && error.code !== '23505') { // Ignore duplicate key errors
            logger.error('Error creating follower relationship (sender->user):', error);
          }
        });

      // Remove from the list
      setFriendRequests(prev => prev.filter(req => req.id !== requestId));

      Alert.alert('Success', 'Friend request accepted!');
    } catch (error) {
      logger.error('Error accepting friend request:', error);
      Alert.alert('Error', 'Failed to accept friend request');
    }
  };

  const handleIgnore = async (requestId: string) => {
    try {
      // Update request status to rejected
      const { error } = await supabase
        .from('friend_requests')
        .update({ status: 'rejected' })
        .eq('id', requestId);

      if (error) throw error;

      // Remove from the list
      setFriendRequests(prev => prev.filter(req => req.id !== requestId));
    } catch (error) {
      logger.error('Error ignoring friend request:', error);
      Alert.alert('Error', 'Failed to ignore friend request');
    }
  };

  const getTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Friend Requests</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {friendRequests.length === 0 ? (
          <Text style={styles.emptyText}>No friend requests</Text>
        ) : (
          friendRequests.map((request) => (
            <View key={request.id} style={styles.requestCard}>
              <TouchableOpacity
                style={styles.requestLeft}
                onPress={() => {
                  router.push({
                    pathname: '/profile/[userId]',
                    params: { userId: request.sender_id },
                  });
                }}
              >
                <View style={styles.avatar}>
                  {request.sender.avatar_url ? (
                    <Image
                      source={{ uri: request.sender.avatar_url }}
                      style={styles.avatarImage}
                    />
                  ) : (
                    <Text style={styles.avatarText}>
                      {request.sender.username?.charAt(0).toUpperCase() || '?'}
                    </Text>
                  )}
                </View>
                <View>
                  <Text style={styles.username}>{request.sender.username}</Text>
                  <Text style={styles.timeAgo}>{getTimeAgo(request.created_at)}</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.actionButtons}>
                <TouchableOpacity
                  style={styles.acceptButton}
                  onPress={() => handleAccept(request.id, request.sender_id)}
                >
                  <Text style={styles.acceptButtonText}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.ignoreButton}
                  onPress={() => handleIgnore(request.id)}
                >
                  <Text style={styles.ignoreButtonText}>Ignore</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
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
  content: {
    flex: 1,
    padding: 16,
  },
  requestCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  requestLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  username: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  timeAgo: {
    fontSize: 13,
    color: '#999',
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  acceptButton: {
    backgroundColor: '#4CAF50',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  acceptButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  ignoreButton: {
    backgroundColor: '#F0F0F0',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  ignoreButtonText: {
    color: '#666',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyText: {
    textAlign: 'center',
    color: '#999',
    fontSize: 14,
    marginTop: 40,
  },
});
