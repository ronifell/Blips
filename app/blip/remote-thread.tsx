import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../lib/contexts/AuthContext';
import { getCommentThread } from '../../lib/services/comments';
import { BlipComment } from '../../lib/services/comments';
import { createComment, toggleCommentLike, deleteComment } from '../../lib/services/comments';
import { logger } from '../../lib/utils/logger';
import { BlurView } from 'expo-blur';

export default function RemoteThreadScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user } = useAuth();

  const commentId = params.commentId as string;

  const [thread, setThread] = useState<BlipComment | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);

  useEffect(() => {
    loadThread();
  }, [commentId]);

  const loadThread = async () => {
    try {
      setIsLoading(true);
      const data = await getCommentThread(commentId);
      setThread(data);
    } catch (error) {
      logger.error('Error loading remote thread:', error);
      Alert.alert('Error', 'Failed to load comment thread');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLike = async (comment: BlipComment) => {
    if (!user) return;

    // Optimistic update
    const wasLiked = comment.is_liked;
    const updatedComment = {
      ...comment,
      is_liked: !wasLiked,
      likes_count: wasLiked ? (comment.likes_count || 0) - 1 : (comment.likes_count || 0) + 1,
    };

    // Update UI optimistically
    if (thread && comment.id === thread.id) {
      setThread(updatedComment);
    } else if (thread) {
      setThread({
        ...thread,
        replies: thread.replies?.map((r) => (r.id === comment.id ? updatedComment : r)),
      });
    }

    try {
      await toggleCommentLike(comment.id);
    } catch (error) {
      logger.error('Error toggling like:', error);
      // Revert optimistic update on error
      if (thread && comment.id === thread.id) {
        setThread(comment);
      } else if (thread) {
        setThread({
          ...thread,
          replies: thread.replies?.map((r) => (r.id === comment.id ? comment : r)),
        });
      }
    }
  };

  const handleReply = async () => {
    if (!user || !thread || !replyText.trim()) return;

    try {
      setIsSubmitting(true);
      const newReply = await createComment({
        blip_id: thread.blip_id,
        content: replyText.trim(),
        parent_comment_id: thread.id, // Always reply to the top-level comment
      });

      if (newReply) {
        // Add the new reply to the thread
        setThread({
          ...thread,
          replies: [...(thread.replies || []), newReply],
        });
        setReplyText('');
        setReplyingToId(null);
      }
    } catch (error) {
      logger.error('Error posting reply:', error);
      Alert.alert('Error', 'Failed to post reply');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (comment: BlipComment) => {
    if (!user) return;

    Alert.alert('Delete Comment', 'Are you sure you want to delete this comment?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteComment(comment.id);
            // Reload thread after deletion
            await loadThread();
          } catch (error) {
            logger.error('Error deleting comment:', error);
            Alert.alert('Error', 'Failed to delete comment');
          }
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={styles.loadingText}>Loading thread...</Text>
        </View>
      </View>
    );
  }

  if (!thread) {
    return (
      <View style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Thread not found</Text>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const isBlipOwner = user?.id === (thread as any).blip?.user_id;
  const isCommentAuthor = (comment: BlipComment) => user?.id === comment.user_id;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.closeButton}>
          <Text style={styles.closeButtonText}>✕</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Remote Thread</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Split View */}
      <View style={styles.splitView}>
        {/* Left: Blurred Video Thumbnail */}
        <View style={styles.leftPanel}>
          {(thread as any).blip?.thumbnail_url ? (
            <View style={styles.thumbnailContainer}>
              <Image
                source={{ uri: (thread as any).blip.thumbnail_url }}
                style={styles.thumbnail}
                resizeMode="cover"
              />
              <BlurView intensity={80} style={StyleSheet.absoluteFill}>
                <View style={styles.blurOverlay}>
                  <Text style={styles.blipLabel}>📍 Blip Location</Text>
                  <Text style={styles.remoteAccessLabel}>
                    Remote Access Enabled{'\n'}(Owner Engaged)
                  </Text>
                </View>
              </BlurView>
            </View>
          ) : (
            <View style={styles.thumbnailPlaceholder}>
              <Text style={styles.thumbnailPlaceholderText}>📹</Text>
              <Text style={styles.blipLabel}>Blip Video</Text>
            </View>
          )}
        </View>

        {/* Right: Comment Thread */}
        <View style={styles.rightPanel}>
          <ScrollView style={styles.threadScroll} contentContainerStyle={styles.threadContent}>
            {/* Remote Access Banner */}
            <View style={styles.remoteAccessBanner}>
              <Text style={styles.remoteAccessBannerText}>
                ✓ You can reply from anywhere (Owner engaged)
              </Text>
            </View>

            {/* Top-level comment */}
            <View style={styles.commentCard}>
              <View style={styles.commentHeader}>
                <View style={styles.userInfo}>
                  <View style={styles.avatar}>
                    {thread.user?.avatar_url ? (
                      <Image
                        source={{ uri: thread.user.avatar_url }}
                        style={styles.avatarImage}
                      />
                    ) : (
                      <Text style={styles.avatarText}>
                        {thread.user?.username?.charAt(0).toUpperCase() || '?'}
                      </Text>
                    )}
                  </View>
                  <View>
                    <View style={styles.usernameRow}>
                      <Text style={styles.username}>@{thread.user?.username}</Text>
                      {isBlipOwner && (
                        <View style={styles.ownerBadge}>
                          <Text style={styles.ownerBadgeText}>OWNER</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.timestamp}>
                      {new Date(thread.created_at).toLocaleDateString()}
                    </Text>
                  </View>
                </View>
                {isCommentAuthor(thread) && (
                  <TouchableOpacity
                    onPress={() => handleDelete(thread)}
                    style={styles.deleteButton}
                  >
                    <Text style={styles.deleteButtonText}>🗑️</Text>
                  </TouchableOpacity>
                )}
              </View>
              <Text style={styles.commentText}>{thread.content}</Text>
              <View style={styles.commentActions}>
                <TouchableOpacity
                  style={styles.actionButton}
                  onPress={() => handleLike(thread)}
                >
                  <Text style={styles.actionIcon}>{thread.is_liked ? '❤️' : '🤍'}</Text>
                  <Text style={styles.actionText}>{thread.likes_count || 0}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionButton}
                  onPress={() => setReplyingToId(replyingToId === thread.id ? null : thread.id)}
                >
                  <Text style={styles.actionIcon}>💬</Text>
                  <Text style={styles.actionText}>Reply</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Replies */}
            {thread.replies && thread.replies.length > 0 && (
              <View style={styles.repliesSection}>
                <Text style={styles.repliesSectionTitle}>
                  {thread.replies.length} {thread.replies.length === 1 ? 'Reply' : 'Replies'}
                </Text>
                {thread.replies.map((reply) => {
                  const isReplyOwner = (reply as any).user_id === (thread as any).blip?.user_id;
                  return (
                    <View key={reply.id} style={styles.replyCard}>
                      <View style={styles.commentHeader}>
                        <View style={styles.userInfo}>
                          <View style={[styles.avatar, styles.replyAvatar]}>
                            {reply.user?.avatar_url ? (
                              <Image
                                source={{ uri: reply.user.avatar_url }}
                                style={styles.avatarImage}
                              />
                            ) : (
                              <Text style={styles.avatarText}>
                                {reply.user?.username?.charAt(0).toUpperCase() || '?'}
                              </Text>
                            )}
                          </View>
                          <View>
                            <View style={styles.usernameRow}>
                              <Text style={styles.username}>@{reply.user?.username}</Text>
                              {isReplyOwner && (
                                <View style={styles.ownerBadge}>
                                  <Text style={styles.ownerBadgeText}>OWNER</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.timestamp}>
                              {new Date(reply.created_at).toLocaleDateString()}
                            </Text>
                          </View>
                        </View>
                        {isCommentAuthor(reply) && (
                          <TouchableOpacity
                            onPress={() => handleDelete(reply)}
                            style={styles.deleteButton}
                          >
                            <Text style={styles.deleteButtonText}>🗑️</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={styles.commentText}>{reply.content}</Text>
                      <View style={styles.commentActions}>
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => handleLike(reply)}
                        >
                          <Text style={styles.actionIcon}>{reply.is_liked ? '❤️' : '🤍'}</Text>
                          <Text style={styles.actionText}>{reply.likes_count || 0}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Empty state for no replies */}
            {(!thread.replies || thread.replies.length === 0) && (
              <View style={styles.emptyReplies}>
                <Text style={styles.emptyRepliesText}>No replies yet</Text>
              </View>
            )}
          </ScrollView>

          {/* Reply Input */}
          <View style={styles.replyInputContainer}>
            <TextInput
              style={styles.replyInput}
              placeholder="Add a reply..."
              placeholderTextColor="#999"
              value={replyText}
              onChangeText={setReplyText}
              multiline
              maxLength={500}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                (!replyText.trim() || isSubmitting) && styles.sendButtonDisabled,
              ]}
              onPress={handleReply}
              disabled={!replyText.trim() || isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.sendButtonText}>Send</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 24,
    paddingHorizontal: 40,
  },
  errorText: {
    color: '#fff',
    fontSize: 18,
    textAlign: 'center',
  },
  backButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 25,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingTop: 60,
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  headerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  placeholder: {
    width: 40,
  },
  splitView: {
    flex: 1,
    flexDirection: 'row',
  },
  leftPanel: {
    width: '40%',
    backgroundColor: '#1a1a1a',
    borderRightWidth: 1,
    borderRightColor: '#333',
  },
  rightPanel: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  thumbnailContainer: {
    flex: 1,
    position: 'relative',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  blurOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  blipLabel: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  remoteAccessLabel: {
    color: '#4ADE80',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    backgroundColor: 'rgba(74, 222, 128, 0.15)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    overflow: 'hidden',
  },
  thumbnailPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  thumbnailPlaceholderText: {
    fontSize: 64,
  },
  remoteAccessBanner: {
    backgroundColor: 'rgba(74, 222, 128, 0.15)',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  remoteAccessBannerText: {
    color: '#4ADE80',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  threadScroll: {
    flex: 1,
  },
  threadContent: {
    padding: 16,
  },
  commentCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  commentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  replyAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  username: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  ownerBadge: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  ownerBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  timestamp: {
    color: '#999',
    fontSize: 12,
    marginTop: 2,
  },
  deleteButton: {
    padding: 4,
  },
  deleteButtonText: {
    fontSize: 16,
  },
  commentText: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 12,
  },
  commentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionIcon: {
    fontSize: 16,
  },
  actionText: {
    color: '#999',
    fontSize: 13,
    fontWeight: '500',
  },
  repliesSection: {
    marginTop: 8,
  },
  repliesSectionTitle: {
    color: '#999',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    paddingLeft: 4,
  },
  replyCard: {
    backgroundColor: '#151515',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    marginLeft: 20,
    borderLeftWidth: 2,
    borderLeftColor: '#FF6B9D',
  },
  emptyReplies: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyRepliesText: {
    color: '#666',
    fontSize: 14,
    fontStyle: 'italic',
  },
  replyInputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    padding: 16,
    backgroundColor: '#1a1a1a',
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  replyInput: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    paddingTop: 10,
    color: '#fff',
    fontSize: 15,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: '#333',
  },
  sendButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 60,
  },
  sendButtonDisabled: {
    backgroundColor: '#666',
    opacity: 0.5,
  },
  sendButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});
