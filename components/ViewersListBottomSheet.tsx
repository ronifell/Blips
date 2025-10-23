import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Image,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getBlipViewers, BlipViewer } from '../lib/services/blips';
import { logger } from '../lib/utils/logger';
import { formatDistanceToNow } from 'date-fns';

interface ViewersListBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  blipId: string;
  blipOwnerId: string;
}

export default function ViewersListBottomSheet({
  visible,
  onClose,
  blipId,
  blipOwnerId,
}: ViewersListBottomSheetProps) {
  const router = useRouter();
  const [viewers, setViewers] = useState<BlipViewer[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      // Slide in animation
      Animated.spring(slideAnim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 50,
        friction: 8,
      }).start();

      loadViewers();
    } else {
      // Slide out animation
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [visible]);

  const loadViewers = async () => {
    setIsLoading(true);
    try {
      const viewersList = await getBlipViewers(blipId);
      // Filter out the owner from the viewers list
      const filteredViewers = viewersList.filter(viewer => viewer.id !== blipOwnerId);
      setViewers(filteredViewers);
    } catch (error) {
      logger.error('Error loading viewers:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const translateY = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [600, 0],
  });

  const renderViewer = ({ item }: { item: BlipViewer }) => {
    const timeAgo = formatDistanceToNow(new Date(item.viewed_at), { addSuffix: true });

    const handlePress = () => {
      onClose(); // Close the modal first
      router.push(`/profile/${item.id}` as any);
    };

    return (
      <TouchableOpacity style={styles.viewerItem} onPress={handlePress} activeOpacity={0.7}>
        <View style={styles.viewerAvatarContainer}>
          {item.avatar_url ? (
            <Image source={{ uri: item.avatar_url }} style={styles.viewerAvatar} />
          ) : (
            <View style={[styles.viewerAvatar, styles.viewerAvatarPlaceholder]}>
              <Text style={styles.viewerAvatarText}>
                {(item.display_name || item.username).charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          {item.is_verified && (
            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark-circle" size={16} color="#5B7FFF" />
            </View>
          )}
        </View>

        <View style={styles.viewerInfo}>
          <View style={styles.viewerNameRow}>
            <Text style={styles.viewerName}>
              {item.display_name || `@${item.username}`}
            </Text>
            {item.is_private && (
              <View style={styles.privateBadge}>
                <Ionicons name="lock-closed" size={12} color="#666" />
                <Text style={styles.privateBadgeText}>Private</Text>
              </View>
            )}
          </View>
          {item.display_name && (
            <Text style={styles.viewerUsername}>@{item.username}</Text>
          )}
          <Text style={styles.viewerTime}>{timeAgo}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <Animated.View
          style={[
            styles.container,
            { transform: [{ translateY }] },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.header}>
            <View style={styles.handle} />
            <Text style={styles.title}>Viewed by {viewers.length}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={24} color="#333" />
            </TouchableOpacity>
          </View>

          {isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#FF6B9D" />
            </View>
          ) : viewers.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="eye-off-outline" size={48} color="#999" />
              <Text style={styles.emptyText}>No views yet</Text>
            </View>
          ) : (
            <FlatList
              data={viewers}
              renderItem={renderViewer}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            />
          )}
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    paddingBottom: 34, // Safe area padding
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  handle: {
    position: 'absolute',
    top: 8,
    width: 40,
    height: 4,
    backgroundColor: '#ddd',
    borderRadius: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
  },
  closeButton: {
    position: 'absolute',
    right: 16,
    padding: 4,
  },
  loadingContainer: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
    marginTop: 12,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  viewerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5',
  },
  viewerAvatarContainer: {
    position: 'relative',
    marginRight: 12,
  },
  viewerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  viewerAvatarPlaceholder: {
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewerAvatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#fff',
    borderRadius: 12,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewerInfo: {
    flex: 1,
  },
  viewerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  viewerName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  privateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#f0f0f0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  privateBadgeText: {
    fontSize: 10,
    color: '#666',
    fontWeight: '500',
  },
  viewerUsername: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  viewerTime: {
    fontSize: 12,
    color: '#999',
    marginTop: 4,
  },
});
