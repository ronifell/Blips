import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type MapStyleType = 'standard' | 'dark' | 'custom' | 'retro' | 'auto';

interface MapHeaderProps {
  notificationCount?: number;
  messageCount?: number;
  onChatPress: () => void;
  onNotificationPress: () => void;
  onMenuPress?: () => void;
  mapStyle?: MapStyleType;
  onMapStylePress?: () => void;
  isDarkMode?: boolean;
}

export default function MapHeader({
  notificationCount = 0,
  messageCount = 0,
  onChatPress,
  onNotificationPress,
  onMenuPress,
  mapStyle = 'auto',
  onMapStylePress,
  isDarkMode = false,
}: MapHeaderProps) {
  const insets = useSafeAreaInsets();

  const getMapStyleIcon = () => {
    if (mapStyle === 'auto') {
      return 'partly-sunny-outline';
    } else if (mapStyle === 'standard') {
      return 'sunny-outline';
    } else {
      return 'moon-outline';
    }
  };

  const iconColor = isDarkMode ? '#FFFFFF' : '#000';
  const buttonBg = isDarkMode ? '#2A2A2A' : '#fff';

  return (
    <View style={[styles.container, { top: insets.top + (Platform.OS === 'android' ? 10 : 5) }]}>
      {/* Map Style Icon */}
      {onMapStylePress && (
        <TouchableOpacity
          style={[styles.iconButton, { backgroundColor: buttonBg }]}
          onPress={onMapStylePress}
          activeOpacity={0.7}
        >
          <Ionicons name={getMapStyleIcon()} size={22} color={iconColor} />
        </TouchableOpacity>
      )}

      {/* Chat Icon with Badge */}
      <TouchableOpacity
        style={[styles.iconButton, { backgroundColor: buttonBg }]}
        onPress={onChatPress}
        activeOpacity={0.7}
      >
        <Ionicons name="chatbubble-outline" size={24} color={iconColor} />
        {messageCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {messageCount > 9 ? '9+' : messageCount}
            </Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Notification Icon with Badge */}
      <TouchableOpacity
        style={[styles.iconButton, { backgroundColor: buttonBg }]}
        onPress={onNotificationPress}
        activeOpacity={0.7}
      >
        <Ionicons name="notifications-outline" size={24} color={iconColor} />
        {notificationCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {notificationCount > 9 ? '9+' : notificationCount}
            </Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Menu Icon (optional) */}
      {onMenuPress && (
        <TouchableOpacity
          style={[styles.iconButton, { backgroundColor: buttonBg }]}
          onPress={onMenuPress}
          activeOpacity={0.7}
        >
          <Ionicons name="menu" size={24} color={iconColor} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    // top is set dynamically using safe area insets
    right: 16,
    flexDirection: 'row',
    gap: 12,
    zIndex: 10,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#FF3B30', // Red badge
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
});
