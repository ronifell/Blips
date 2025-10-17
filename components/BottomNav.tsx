import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type NavTab = 'home' | 'explore' | 'camera' | 'people' | 'profile';

interface BottomNavProps {
  currentTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onCameraPress: () => void;
  userAvatarUrl?: string | null;
  username?: string;
  notificationCount?: number;
  messageCount?: number;
}

export default function BottomNav({ currentTab, onTabChange, onCameraPress, userAvatarUrl, username, notificationCount = 0, messageCount = 0 }: BottomNavProps) {
  const insets = useSafeAreaInsets();
  const handlePress = async (tab: NavTab) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (tab === 'camera') {
      onCameraPress();
    } else {
      onTabChange(tab);
    }
  };

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom + (Platform.OS === 'android' ? 10 : 10) }]}>
      <View style={styles.navBar}>
        {/* Home Tab */}
        <TouchableOpacity
          style={styles.tab}
          onPress={() => handlePress('home')}
          activeOpacity={0.7}
        >
          <View style={styles.iconContainer}>
            <Ionicons
              name={currentTab === 'home' ? 'home' : 'home-outline'}
              size={28}
              color="#fff"
            />
          </View>
          <Text style={styles.tabLabel}>Home</Text>
        </TouchableOpacity>

        {/* Explore Tab */}
        <TouchableOpacity
          style={styles.tab}
          onPress={() => handlePress('explore')}
          activeOpacity={0.7}
        >
          <View style={styles.iconContainer}>
            <MaterialCommunityIcons
              name={currentTab === 'explore' ? 'compass' : 'compass-outline'}
              size={28}
              color="#fff"
            />
            {messageCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {messageCount > 99 ? '99+' : messageCount}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.tabLabel}>Explore</Text>
        </TouchableOpacity>

        {/* Camera Button (Center) */}
        <TouchableOpacity
          style={styles.cameraButton}
          onPress={() => handlePress('camera')}
          activeOpacity={0.8}
        >
          <Ionicons name="videocam" size={36} color="#fff" />
        </TouchableOpacity>

        {/* People Tab */}
        <TouchableOpacity
          style={styles.tab}
          onPress={() => handlePress('people')}
          activeOpacity={0.7}
        >
          <View style={styles.iconContainer}>
            <Ionicons
              name={currentTab === 'people' ? 'people' : 'people-outline'}
              size={28}
              color="#fff"
            />
            {notificationCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {notificationCount > 99 ? '99+' : notificationCount}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.tabLabel}>People</Text>
        </TouchableOpacity>

        {/* Profile Tab with Avatar */}
        <TouchableOpacity
          style={styles.tab}
          onPress={() => handlePress('profile')}
          activeOpacity={0.7}
        >
          <View style={styles.iconContainer}>
            <View style={styles.avatarContainer}>
              {userAvatarUrl ? (
                <Image
                  source={{ uri: userAvatarUrl }}
                  style={styles.avatar}
                  cachePolicy="memory-disk"
                />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarText}>
                    {username ? username.charAt(0).toUpperCase() : '?'}
                  </Text>
                </View>
              )}
            </View>
          </View>
          <Text style={styles.tabLabel}>Profile</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    // paddingBottom is set dynamically using safe area insets
    paddingTop: 12,
    backgroundColor: 'transparent',
  },
  navBar: {
    flexDirection: 'row',
    backgroundColor: '#000',
    marginHorizontal: 12,
    borderRadius: 30,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'android' ? 10 : 15,
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingHorizontal: 2,
  },
  iconContainer: {
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Platform.OS === 'android' ? 2 : 0,
  },
  tabLabel: {
    fontSize: Platform.OS === 'android' ? 11 : 13,
    color: '#fff',
    marginTop: Platform.OS === 'android' ? 2 : 4,
    fontWeight: '600',
    textAlign: 'center',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  cameraButton: {
    width: Platform.OS === 'android' ? 65 : 75,
    height: Platform.OS === 'android' ? 65 : 75,
    borderRadius: Platform.OS === 'android' ? 32.5 : 37.5,
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: Platform.OS === 'android' ? 8 : 12,
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 6,
  },
  avatarContainer: {
    width: 28,
    height: 28,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#fff',
  },
  avatar: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: 'bold',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#FF6B9D',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
    borderColor: '#000',
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
});
