import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { useRouter } from 'expo-router';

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

  useEffect(() => {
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

  const handlePress = () => {
    if (type === 'like' && blipId) {
      router.push({
        pathname: '/blip/viewer',
        params: { blipId },
      });
    } else if (type === 'follow' && userId) {
      router.push({
        pathname: '/profile/[userId]',
        params: { userId },
      });
    }
    onDismiss();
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
      <TouchableOpacity
        style={styles.banner}
        onPress={handlePress}
        activeOpacity={0.8}
      >
        <Text style={styles.icon}>{getIcon()}</Text>
        <Text style={styles.message}>{message}</Text>
        <TouchableOpacity onPress={onDismiss} style={styles.closeButton}>
          <Text style={styles.closeIcon}>✕</Text>
        </TouchableOpacity>
      </TouchableOpacity>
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
    padding: 16,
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
  message: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
    fontWeight: '500',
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
