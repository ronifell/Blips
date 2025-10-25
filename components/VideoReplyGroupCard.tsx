import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { VideoReplyGroup } from '../types/video-reply';
import { useDarkMode } from '../lib/contexts/DarkModeContext';
import { useRouter } from 'expo-router';

interface VideoReplyGroupCardProps {
  group: VideoReplyGroup;
  onPress?: () => void;
}

const { width } = Dimensions.get('window');
const CARD_WIDTH = width - 32; // 16px margin on each side

export function VideoReplyGroupCard({ group, onPress }: VideoReplyGroupCardProps) {
  const { isDarkMode } = useDarkMode();
  const router = useRouter();

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    return `${diffDays}d ago`;
  };

  const handlePress = () => {
    if (onPress) {
      onPress();
    } else {
      // Navigate to video reply viewer
      router.push({
        pathname: '/video-replies/viewer',
        params: {
          blipId: group.blip_id,
          blipVideoUrl: group.blip_video_url,
        },
      });
    }
  };

  return (
    <TouchableOpacity
      style={[
        styles.card,
        {
          backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
          borderColor: isDarkMode ? '#3A3A3A' : '#F0F0F0',
        }
      ]}
      onPress={handlePress}
      activeOpacity={0.8}
    >
      {/* Video Preview */}
      <View style={styles.videoPreviewContainer}>
        {group.blip_thumbnail_url ? (
          <Image
            source={{ uri: group.blip_thumbnail_url }}
            style={styles.videoPreview}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={[styles.videoPreview, styles.placeholderPreview]}>
            <Ionicons name="videocam" size={40} color="#666" />
          </View>
        )}

        {/* Play icon overlay */}
        <View style={styles.playIconOverlay}>
          <View style={styles.playIconBackground}>
            <Ionicons name="play" size={24} color="#fff" />
          </View>
        </View>

        {/* Reply count badge */}
        <View style={styles.replyBadge}>
          <Ionicons name="chatbubbles" size={14} color="#fff" style={styles.replyIcon} />
          <Text style={styles.replyBadgeText}>
            {group.total_replies}
          </Text>
        </View>
      </View>

      {/* Info Section */}
      <View style={styles.infoContainer}>
        {/* Latest replier info */}
        <View style={styles.replierRow}>
          <View style={styles.avatarContainer}>
            {group.latest_reply.replier?.avatar_url ? (
              <Image
                source={{ uri: group.latest_reply.replier.avatar_url }}
                style={styles.avatar}
                cachePolicy="memory-disk"
              />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarText}>
                  {group.latest_reply.replier?.username?.charAt(0).toUpperCase() || '?'}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.replierInfo}>
            <Text
              style={[styles.replierName, { color: isDarkMode ? '#FFFFFF' : '#333' }]}
              numberOfLines={1}
            >
              {group.latest_reply.replier?.username || 'Unknown'}
            </Text>
            <Text
              style={[styles.replyTime, { color: isDarkMode ? '#A0A0A0' : '#999' }]}
            >
              Latest reply {formatTimeAgo(group.latest_reply.created_at)}
            </Text>
          </View>

          {/* Unread badge */}
          {group.unread_replies > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadBadgeText}>{group.unread_replies} new</Text>
            </View>
          )}
        </View>

        {/* Total replies text */}
        <Text
          style={[styles.totalRepliesText, { color: isDarkMode ? '#E0E0E0' : '#666' }]}
        >
          {group.total_replies === 1
            ? '1 video reply'
            : `${group.total_replies} video replies`}
        </Text>

        {/* View all button */}
        <View style={styles.viewAllButton}>
          <Text style={styles.viewAllText}>View all replies</Text>
          <Ionicons name="chevron-forward" size={16} color="#FF6B9D" />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    marginHorizontal: 16,
    marginBottom: 16,
    overflow: 'hidden',
    borderWidth: 1,
  },
  videoPreviewContainer: {
    width: '100%',
    height: 200,
    position: 'relative',
  },
  videoPreview: {
    width: '100%',
    height: '100%',
  },
  placeholderPreview: {
    backgroundColor: '#1A1A1A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playIconOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playIconBackground: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  replyBadge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 4,
  },
  replyIcon: {
    marginRight: 2,
  },
  replyBadgeText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  infoContainer: {
    padding: 16,
  },
  replierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  avatarContainer: {
    marginRight: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarPlaceholder: {
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  replierInfo: {
    flex: 1,
  },
  replierName: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  replyTime: {
    fontSize: 13,
  },
  unreadBadge: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  unreadBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  totalRepliesText: {
    fontSize: 14,
    marginBottom: 12,
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    gap: 4,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FF6B9D',
  },
});
