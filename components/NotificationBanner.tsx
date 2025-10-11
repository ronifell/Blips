import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
import { logger } from '../lib/utils/logger';

interface NotificationBannerProps {
  message: string;
  type: 'like' | 'follow' | 'friend_request';
  blipId?: string;
  userId?: string;
  onDismiss: () => void;
}

export default function NotificationBanner({
  message,
  type,
  blipId,
  userId,
  onDismiss,
}: NotificationBannerProps) {
  const router = useRouter();
  const slideAnim = new Animated.Value(-100);
  const [blipData, setBlipData] = useState<{
    thumbnail_url: string | null;
    video_url: string;
    user_id: string;
    latitude: number;
    longitude: number;
  } | null>(null);

  useEffect(() => {
    logger.log('🔔 NotificationBanner mounted:', { type, blipId, userId, message });

    // Fetch blip data if it's a like notification
    if (type === 'like' && blipId) {
      logger.log('❤️ Like notification - fetching blip data for:', blipId);
      loadBlipData();
    } else {
      logger.log('ℹ️ Non-like notification or missing blipId');
    }

    // Slide in animation
    Animated.spring(slideAnim, {
      toValue: 0,
      tension: 40,
      friction: 7,
      useNativeDriver: true,
    }).start();

    // Auto dismiss after 5 seconds
    const timer = setTimeout(onDismiss, 5000);

    return () => clearTimeout(timer);
  }, []);

  const loadBlipData = async () => {
    if (!blipId) {
      logger.log('⚠️ loadBlipData called but no blipId');
      return;
    }

    logger.log('📡 Fetching blip data from database...');
    try {
      const { data, error } = await supabase
        .from('blips')
        .select('thumbnail_url, video_url, user_id, latitude, longitude')
        .eq('id', blipId)
        .single();

      if (error) {
        logger.error('❌ Error loading blip data:', error);
        return;
      }

      if (data) {
        logger.log('✅ Blip data loaded:', {
          has_thumbnail: !!data.thumbnail_url,
          thumbnail_url: data.thumbnail_url?.substring(0, 50) + '...'
        });
        setBlipData(data);
      } else {
        logger.log('⚠️ No blip data returned from database');
      }
    } catch (error) {
      logger.error('❌ Exception loading blip data:', error);
    }
  };

  const handleMessagePress = () => {
    // Clicking the message/text area goes to the user's profile
    if (userId) {
      router.push({
        pathname: '/profile/[userId]',
        params: { userId },
      });
      onDismiss();
    }
  };

  const handleThumbnailPress = () => {
    // Clicking the thumbnail opens the blip viewer
    if (type === 'like' && blipId && blipData) {
      router.push({
        pathname: '/blip/viewer',
        params: {
          blipId,
          videoUrl: blipData.video_url,
          userId: blipData.user_id,
          username: '', // Will be loaded in viewer
          blipLatitude: blipData.latitude,
          blipLongitude: blipData.longitude,
          distance: '0',
          viewCount: 0,
        },
      });
      onDismiss();
    }
  };

  const getIcon = () => {
    switch (type) {
      case 'like':
        return '❤️';
      case 'follow':
        return '👤';
      case 'friend_request':
        return '👥';
      default:
        return '🔔';
    }
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <View style={styles.banner}>
        <Text style={styles.icon}>{getIcon()}</Text>

        {/* Message area - clickable to go to user profile */}
        <TouchableOpacity
          style={styles.messageContainer}
          onPress={handleMessagePress}
          activeOpacity={0.7}
        >
          <Text style={styles.message}>{message}</Text>
        </TouchableOpacity>

        {/* Blip thumbnail - only for like notifications */}
        {type === 'like' && blipData?.thumbnail_url && (
          <TouchableOpacity
            onPress={handleThumbnailPress}
            activeOpacity={0.7}
            style={styles.thumbnailContainer}
          >
            <Image
              source={{ uri: blipData.thumbnail_url }}
              style={styles.thumbnail}
              resizeMode="cover"
            />
            <View style={styles.playIconSmall}>
              <Text style={styles.playIconText}>▶️</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Close button */}
        <TouchableOpacity onPress={onDismiss} style={styles.closeButton}>
          <Text style={styles.closeIcon}>✕</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 60,
    left: 16,
    right: 16,
    zIndex: 9999,
  },
  banner: {
    backgroundColor: '#000',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
  },
  icon: {
    fontSize: 24,
    marginRight: 12,
  },
  messageContainer: {
    flex: 1,
  },
  message: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '500',
  },
  thumbnailContainer: {
    width: 50,
    height: 50,
    borderRadius: 8,
    overflow: 'hidden',
    marginLeft: 8,
    marginRight: 8,
    position: 'relative',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  playIconSmall: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  playIconText: {
    fontSize: 20,
  },
  closeButton: {
    padding: 4,
  },
  closeIcon: {
    color: '#fff',
    fontSize: 18,
    opacity: 0.8,
  },
});
