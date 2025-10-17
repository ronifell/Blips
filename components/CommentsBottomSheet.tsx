import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Alert,
  Animated,
} from 'react-native';
import {
  BlipComment,
  CommentFilter,
  createComment,
  getBlipComments,
  toggleCommentLike,
  deleteComment,
  canCommentRemotely,
} from '../lib/services/comments';
import { isUserAtLocation } from '../lib/utils/location';
import { logger } from '../lib/utils/logger';
import { useAuth } from '../lib/contexts/AuthContext';

interface CommentsBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  blipId: string;
  blipOwnerId: string;
  blipLatitude: number;
  blipLongitude: number;
  isRemoteAccess?: boolean; // True when accessing from notification
  initialCommentId?: string; // For remote access to specific thread
}

export default function CommentsBottomSheet({
  visible,
  onClose,
  blipId,
  blipOwnerId,
  blipLatitude,
  blipLongitude,
  isRemoteAccess = false,
  initialCommentId,
}: CommentsBottomSheetProps) {
  const { user } = useAuth();
  const [comments, setComments] = useState<BlipComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeFilter, setActiveFilter] = useState<CommentFilter>('recent');
  const [replyingTo, setReplyingTo] = useState<BlipComment | null>(null);
  const [canComment, setCanComment] = useState(false);
  const [hasRemoteAccess, setHasRemoteAccess] = useState(false);
  const slideAnim = useRef(new Animated.Value(0)).current;

  // Owner check
  const isOwner = user?.id === blipOwnerId;

  useEffect(() => {
    if (visible) {
      // Slide in animation
      Animated.spring(slideAnim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 50,
        friction: 8,
      }).start();

      loadComments();
      checkCommentPermissions();
    } else {
      // Slide out animation
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, activeFilter]);

  const checkCommentPermissions = async () => {
    if (!user) {
      setCanComment(false);
      return;
    }

    // Owner can always comment
    if (isOwner) {
      setCanComment(true);
      return;
    }

    // Check if user has remote access (owner-engaged)
    const hasRemote = await canCommentRemotely(blipId, user.id);
    setHasRemoteAccess(hasRemote);

    // If remote access, can comment from anywhere
    if (hasRemote || isRemoteAccess) {
      setCanComment(true);
      return;
    }

    // Otherwise check location
    const atLocation = await isUserAtLocation(blipLatitude, blipLongitude, 100);
    setCanComment(atLocation);
  };

  const loadComments = async () => {
    setIsLoading(true);
    try {
      const loadedComments = await getBlipComments(blipId, activeFilter);

      // Filter comments for remote access - only show user's thread
      if (isRemoteAccess && initialCommentId && !isOwner) {
        const userThread = loadedComments.find(c => c.id === initialCommentId);
        setComments(userThread ? [userThread] : []);
      } else {
        setComments(loadedComments);
      }
    } catch (error) {
      logger.error('Error loading comments:', error);
      Alert.alert('Error', 'Failed to load comments');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitComment = async () => {
    if (!commentText.trim()) {
      Alert.alert('Empty Comment', 'Please enter a comment');
      return;
    }

    if (!canComment && !isOwner) {
      Alert.alert(
        'Location Required',
        'You must be at the blip location to comment, or wait for the owner to engage with your first comment.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await createComment({
        blip_id: blipId,
        content: commentText.trim(),
        parent_comment_id: replyingTo?.id,
      });

      setCommentText('');
      setReplyingTo(null);
      await loadComments();
    } catch (error) {
      logger.error('Error submitting comment:', error);
      Alert.alert('Error', 'Failed to post comment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLikeComment = async (commentId: string) => {
    try {
      await toggleCommentLike(commentId);
      await loadComments(); // Refresh to update like counts
    } catch (error) {
      logger.error('Error liking comment:', error);
      Alert.alert('Error', 'Failed to like comment');
    }
  };

  const handleDeleteComment = (commentId: string) => {
    Alert.alert('Delete Comment', 'Are you sure you want to delete this comment?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteComment(commentId);
            await loadComments();
          } catch (error) {
            logger.error('Error deleting comment:', error);
            Alert.alert('Error', 'Failed to delete comment');
          }
        },
      },
    ]);
  };

  const renderComment = ({ item }: { item: BlipComment }) => {
    const isCommentOwner = item.user_id === user?.id;
    const isBlipOwner = item.user_id === blipOwnerId;

    return (
      <View style={styles.commentContainer}>
        {/* Comment Header */}
        <View style={styles.commentHeader}>
          <View style={styles.commentUserInfo}>
            <View style={[styles.commentAvatar, isBlipOwner && styles.ownerAvatar]}>
              {item.user?.avatar_url ? (
                <Image source={{ uri: item.user.avatar_url }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText}>
                  {item.user?.username?.charAt(0).toUpperCase() || '?'}
                </Text>
              )}
            </View>
            <View style={styles.commentUserDetails}>
              <View style={styles.usernameRow}>
                <Text style={styles.commentUsername}>@{item.user?.username || 'Unknown'}</Text>
                {isBlipOwner && <View style={styles.ownerBadge}><Text style={styles.ownerBadgeText}>OWNER</Text></View>}
                {item.is_owner_engaged && !isBlipOwner && (
                  <View style={styles.engagedBadge}>
                    <Text style={styles.engagedBadgeText}>✓ CAN REPLY</Text>
                  </View>
                )}
              </View>
              <Text style={styles.commentTime}>
                {new Date(item.created_at).toLocaleDateString()}
              </Text>
            </View>
          </View>

          {/* Delete button for own comments OR blip owner */}
          {(isCommentOwner || isOwner) && (
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => handleDeleteComment(item.id)}
            >
              <Text style={styles.deleteButtonText}>×</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Comment Content */}
        <Text style={styles.commentContent}>{item.content}</Text>

        {/* Comment Actions */}
        <View style={styles.commentActions}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => handleLikeComment(item.id)}
          >
            <Text style={styles.actionIcon}>{item.is_liked ? '❤️' : '🤍'}</Text>
            <Text style={styles.actionCount}>{item.likes_count || 0}</Text>
          </TouchableOpacity>

          {/* Hide reply button on user's own comments */}
          {!isCommentOwner && (
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => setReplyingTo(item)}
            >
              <Text style={styles.actionText}>Reply</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Replies */}
        {item.replies && item.replies.length > 0 && (
          <View style={styles.repliesContainer}>
            {item.replies.map((reply) => {
              const isReplyOwner = reply.user_id === user?.id;
              const isReplyBlipOwner = reply.user_id === blipOwnerId;

              return (
                <View key={reply.id} style={styles.replyContainer}>
                  <View style={styles.commentHeader}>
                    <View style={styles.commentUserInfo}>
                      <View style={[styles.commentAvatar, styles.replyAvatar, isReplyBlipOwner && styles.ownerAvatar]}>
                        {reply.user?.avatar_url ? (
                          <Image source={{ uri: reply.user.avatar_url }} style={styles.avatarImage} />
                        ) : (
                          <Text style={styles.avatarText}>
                            {reply.user?.username?.charAt(0).toUpperCase() || '?'}
                          </Text>
                        )}
                      </View>
                      <View style={styles.commentUserDetails}>
                        <View style={styles.usernameRow}>
                          <Text style={styles.commentUsername}>@{reply.user?.username || 'Unknown'}</Text>
                          {isReplyBlipOwner && <View style={styles.ownerBadge}><Text style={styles.ownerBadgeText}>OWNER</Text></View>}
                        </View>
                        <Text style={styles.commentTime}>
                          {new Date(reply.created_at).toLocaleDateString()}
                        </Text>
                      </View>
                    </View>

                    {/* Delete button for own replies OR blip owner */}
                    {(isReplyOwner || isOwner) && (
                      <TouchableOpacity
                        style={styles.deleteButton}
                        onPress={() => handleDeleteComment(reply.id)}
                      >
                        <Text style={styles.deleteButtonText}>×</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <Text style={styles.commentContent}>{reply.content}</Text>

                  <View style={styles.commentActions}>
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={() => handleLikeComment(reply.id)}
                    >
                      <Text style={styles.actionIcon}>{reply.is_liked ? '❤️' : '🤍'}</Text>
                      <Text style={styles.actionCount}>{reply.likes_count || 0}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  const translateY = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [600, 0],
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1, justifyContent: 'flex-end' }}
          keyboardVerticalOffset={0}
        >
          <Animated.View
            style={[
              styles.container,
              {
                transform: [{ translateY }],
              },
            ]}
          >
          {/* Handle Bar */}
          <View style={styles.handleBar} />

          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Comments</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeButtonText}>×</Text>
            </TouchableOpacity>
          </View>

          {/* Remote Access Badge */}
          {(hasRemoteAccess || isRemoteAccess) && !isOwner && (
            <View style={styles.remoteAccessBanner}>
              <Text style={styles.remoteAccessText}>
                ✓ You can reply from anywhere (Owner engaged)
              </Text>
            </View>
          )}

          {/* Filter Tabs */}
          {!isRemoteAccess && (
            <View style={styles.filterTabs}>
              <TouchableOpacity
                style={[styles.filterTab, activeFilter === 'recent' && styles.filterTabActive]}
                onPress={() => setActiveFilter('recent')}
              >
                <Text style={[styles.filterTabText, activeFilter === 'recent' && styles.filterTabTextActive]}>
                  Recent
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.filterTab, activeFilter === 'most_liked' && styles.filterTabActive]}
                onPress={() => setActiveFilter('most_liked')}
              >
                <Text style={[styles.filterTabText, activeFilter === 'most_liked' && styles.filterTabTextActive]}>
                  Most Liked
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.filterTab, activeFilter === 'owner_engaged' && styles.filterTabActive]}
                onPress={() => setActiveFilter('owner_engaged')}
              >
                <Text style={[styles.filterTabText, activeFilter === 'owner_engaged' && styles.filterTabTextActive]}>
                  Owner Engaged
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Comments List */}
          {isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#FF6B9D" />
            </View>
          ) : comments.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>💬</Text>
              <Text style={styles.emptyText}>No comments yet</Text>
              <Text style={styles.emptySubtext}>Be the first to comment!</Text>
            </View>
          ) : (
            <FlatList
              data={comments}
              renderItem={renderComment}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.commentsList}
              showsVerticalScrollIndicator={false}
              style={styles.commentsListContainer}
            />
          )}

          {/* Comment Input */}
          {replyingTo && (
            <View style={styles.replyingToContainer}>
              <Text style={styles.replyingToText}>
                Replying to @{replyingTo.user?.username}
              </Text>
              <TouchableOpacity onPress={() => setReplyingTo(null)}>
                <Text style={styles.cancelReplyText}>×</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.inputContainer}>
            <TextInput
              style={styles.input}
              placeholder={
                !canComment && !isOwner
                  ? 'Must be at location to comment'
                  : 'Add a comment...'
              }
              placeholderTextColor="#999"
              value={commentText}
              onChangeText={setCommentText}
              multiline
              maxLength={500}
              editable={canComment || isOwner}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                (!commentText.trim() || isSubmitting) && styles.sendButtonDisabled,
              ]}
              onPress={handleSubmitComment}
              disabled={!commentText.trim() || isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.sendButtonText}>→</Text>
              )}
            </TouchableOpacity>
          </View>
        </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  container: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  handleBar: {
    width: 40,
    height: 4,
    backgroundColor: '#DDD',
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F0F0F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 24,
    color: '#666',
    fontWeight: 'bold',
  },
  remoteAccessBanner: {
    backgroundColor: '#E8F5E9',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#C8E6C9',
  },
  remoteAccessText: {
    color: '#2E7D32',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  filterTabs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
    alignItems: 'center',
  },
  filterTabActive: {
    backgroundColor: '#FF6B9D',
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
  },
  filterTabTextActive: {
    color: '#fff',
  },
  commentsListContainer: {
    flexGrow: 1,
    flexShrink: 1,
  },
  loadingContainer: {
    minHeight: 200,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyContainer: {
    minHeight: 200,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
    marginBottom: 4,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
  },
  commentsList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  commentContainer: {
    marginBottom: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  commentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  commentUserInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
  },
  commentAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    overflow: 'hidden',
  },
  ownerAvatar: {
    borderWidth: 2,
    borderColor: '#FFD700',
  },
  replyAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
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
  commentUserDetails: {
    flex: 1,
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  commentUsername: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  ownerBadge: {
    backgroundColor: '#FFD700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  ownerBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#000',
  },
  engagedBadge: {
    backgroundColor: '#4CAF50',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  engagedBadgeText: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#fff',
  },
  commentTime: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  deleteButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F0F0F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteButtonText: {
    fontSize: 18,
    color: '#999',
  },
  commentContent: {
    fontSize: 14,
    color: '#333',
    lineHeight: 20,
    marginBottom: 8,
  },
  commentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionIcon: {
    fontSize: 16,
  },
  actionCount: {
    fontSize: 12,
    color: '#666',
    fontWeight: '600',
  },
  actionText: {
    fontSize: 13,
    color: '#FF6B9D',
    fontWeight: '600',
  },
  repliesContainer: {
    marginTop: 12,
    marginLeft: 46,
    gap: 12,
  },
  replyContainer: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  replyingToContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#F5F5F5',
    borderTopWidth: 1,
    borderTopColor: '#EEE',
  },
  replyingToText: {
    fontSize: 13,
    color: '#666',
    fontWeight: '500',
  },
  cancelReplyText: {
    fontSize: 24,
    color: '#999',
    fontWeight: 'bold',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    color: '#333',
    maxHeight: 100,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.5,
  },
  sendButtonText: {
    fontSize: 20,
    color: '#fff',
    fontWeight: 'bold',
  },
});
