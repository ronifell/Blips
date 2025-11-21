import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, Alert, ActivityIndicator, TextInput, ScrollView, Dimensions, Keyboard, FlatList, Modal, Animated, Image as RNImage } from 'react-native';
import { Image } from 'expo-image';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { getNearbyBlips, getSavedBlips, getRecentlyViewedBlips, getBlipsByCategory } from '../lib/services/blips';
import { BlipWithDistance } from '../lib/types/database';
import { supabase } from '../lib/supabase';
import { getAdminDropsNearLocation } from '../lib/services/admin-drops';
import { AdminDrop } from '@/types/admin-drop';
import { useAuth } from '../lib/contexts/AuthContext';
import { useDarkMode } from '../lib/contexts/DarkModeContext';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNotificationListener } from '../lib/hooks/useNotificationListener';
import NotificationBanner from '../components/NotificationBanner';
import { logger } from '@/lib/utils/logger';
import { EmptyState } from '@/components/EmptyState';
import { formatBlipTime } from '@/lib/utils/time';
import FilterTabs, { FilterType } from '@/components/FilterTabs';
import SearchBar from '@/components/SearchBar';
import BottomNav, { NavTab } from '@/components/BottomNav';
import MapHeader from '@/components/MapHeader';
import { LinearGradient } from 'expo-linear-gradient';
import { updateUserLocation } from '../lib/services/notifications';
import { getUnreadCounts } from '../lib/services/notifications_optimized';
import { darkMapStyle, customDarkMapStyle, retroWaveMapStyle, MapStyleType, isDaytime } from '../lib/mapStyles';
import { Video, ResizeMode } from 'expo-av';

// Google's headquarters fallback location (Mountain View, CA)
const FALLBACK_GOOGLE_LOCATION = {
  latitude: 37.422,
  longitude: -122.084,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};

// Helper to get environment variables (works in both dev and production)
const getGoogleMapsApiKey = (): string => {
  const extraConfig = Constants.expoConfig?.extra;
  return extraConfig?.googleMapsApiKey || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
};

// Helper function to adjust color brightness for gradients
function adjustColorBrightness(hex: string, percent: number): string {
  // Remove the # if present
  hex = hex.replace('#', '');

  // Parse the hex color
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);

  // Calculate new values
  const newR = Math.max(0, Math.min(255, r + (r * percent / 100)));
  const newG = Math.max(0, Math.min(255, g + (g * percent / 100)));
  const newB = Math.max(0, Math.min(255, b + (b * percent / 100)));

  // Convert back to hex
  return `#${Math.round(newR).toString(16).padStart(2, '0')}${Math.round(newG).toString(16).padStart(2, '0')}${Math.round(newB).toString(16).padStart(2, '0')}`;
}

// Cluster marker component with React.memo
const ClusterMarker = React.memo(({ count, blips }: { count: number; blips: BlipWithDistance[] }) => {
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const [avatars, setAvatars] = useState<Array<{ userId: string; avatarUrl: string | null; username: string }>>([]);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    // Subtle bounce animation on mount
    const animation = Animated.spring(scaleAnim, {
      toValue: 1,
      tension: 100,
      friction: 8,
      useNativeDriver: true,
    });
    animation.start();

    // Load avatars for first 4 unique users
    loadAvatars();

    // Cleanup: mark component as unmounted and stop animations
    return () => {
      isMountedRef.current = false;
      animation.stop(); // Stop animation to prevent memory leaks
      scaleAnim.setValue(0); // Reset animation value
      logger.log('👤 [ClusterMarker] Component unmounting, stopped animations');
    };
  }, [blips]);

  const loadAvatars = async () => {
    // Get first 4 unique user IDs
    const uniqueUserIds = [...new Set(blips.map(b => b.user_id))].slice(0, 4);
    logger.log('👤 [ClusterMarker] Loading avatars for', uniqueUserIds.length, 'users:', uniqueUserIds);

    try {
      const startTime = Date.now();

      // Batch fetch all users in a single query (PERFORMANCE FIX)
      const { data, error } = await supabase
        .from('users')
        .select('id, avatar_url, username, is_verified')
        .in('id', uniqueUserIds);

      const elapsed = Date.now() - startTime;

      if (error) {
        logger.log(`   ❌ [ClusterMarker] Batch query error: ${error.message} (${elapsed}ms)`);
        // Fallback to empty avatars
        const loadedAvatars = uniqueUserIds.map(userId => ({
          userId,
          avatarUrl: null,
          username: '',
        }));
        if (isMountedRef.current) {
          setAvatars(loadedAvatars);
        }
        return;
      }

      logger.log(`   ✅ [ClusterMarker] Batch loaded ${data?.length || 0} users (${elapsed}ms)`);

      // Map results to maintain order of uniqueUserIds
      const loadedAvatars = uniqueUserIds.map(userId => {
        const userData = data?.find(u => u.id === userId);
        return {
          userId,
          avatarUrl: userData?.avatar_url || null,
          username: userData?.username || '',
        };
      });

      logger.log('👤 [ClusterMarker] All avatars processed:', loadedAvatars.length);

      // Only update state if component is still mounted
      if (isMountedRef.current) {
        setAvatars(loadedAvatars);
        logger.log('👤 [ClusterMarker] Avatars state updated');
      } else {
        logger.log('👤 [ClusterMarker] Component unmounted, skipping state update');
      }
    } catch (err) {
      logger.log(`   💥 [ClusterMarker] Exception loading avatars:`, err);
      // Fallback to empty avatars
      const loadedAvatars = uniqueUserIds.map(userId => ({
        userId,
        avatarUrl: null,
        username: '',
      }));
      if (isMountedRef.current) {
        setAvatars(loadedAvatars);
      }
    }
  };

  // Dynamic size based on count
  const getSize = () => {
    if (count < 5) return 70;
    if (count < 10) return 80;
    if (count < 20) return 90;
    return 100;
  };

  const size = getSize();
  const avatarSize = size * 0.28; // Avatar is ~28% of bubble size

  return (
    <Animated.View
      style={[
        styles.glassClusterContainer,
        {
          transform: [{ scale: scaleAnim }]
        }
      ]}
    >
      {/* Glass bubble */}
      <View style={[styles.glassBubble, { width: size, height: size, borderRadius: size / 2 }]}>
        {/* Glass shine/reflection layers */}
        <View style={[styles.glassBubbleInner, { borderRadius: size / 2 }]} />
        <View style={[styles.glassBubbleShine, { borderRadius: size / 2 }]} />

        {/* Avatars inside bubble */}
        <View style={styles.avatarsContainer}>
          {avatars.map((avatar, index) => (
            <View
              key={avatar.userId}
              style={[
                styles.miniAvatar,
                {
                  width: avatarSize,
                  height: avatarSize,
                  borderRadius: avatarSize / 2,
                  position: 'absolute',
                  // Position avatars in a circular pattern
                  left: size / 2 - avatarSize / 2 + (Math.cos((index * Math.PI * 2) / avatars.length - Math.PI / 2) * (size * 0.22)),
                  top: size / 2 - avatarSize / 2 + (Math.sin((index * Math.PI * 2) / avatars.length - Math.PI / 2) * (size * 0.22)),
                }
              ]}
            >
              {avatar.avatarUrl ? (
                <Image
                  source={{ uri: avatar.avatarUrl }}
                  style={[styles.miniAvatarImage, { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 }]}
                  cachePolicy="memory-disk"
                />
              ) : (
                <View style={[styles.miniAvatarPlaceholder, { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 }]}>
                  <Text style={[styles.miniAvatarText, { fontSize: avatarSize * 0.5 }]}>
                    {avatar.username ? avatar.username.charAt(0).toUpperCase() : '?'}
                  </Text>
                </View>
              )}
              {/* Blur overlay */}
              <View style={[styles.avatarBlurOverlay, { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 }]} />
            </View>
          ))}
        </View>

        {/* Count badge */}
        <View style={styles.countBadge}>
          <Text style={styles.countBadgeText}>{count}</Text>
        </View>
      </View>

      {/* Pin point */}
      <View style={styles.glassPinPoint} />
    </Animated.View>
  );
}, (prevProps, nextProps) => {
  return prevProps.count === nextProps.count &&
         prevProps.blips.length === nextProps.blips.length &&
         prevProps.blips[0]?.id === nextProps.blips[0]?.id;
});

// BlipMarker component to show user avatar with React.memo
const BlipMarker = React.memo(({ blipId, userId, hasViewed, isScheduled, isFriendsOnly, isPersonalized, isPersonalizedSent, borderColor }: { blipId: string; userId: string; hasViewed?: boolean; isScheduled?: boolean; isFriendsOnly?: boolean; isPersonalized?: boolean; isPersonalizedSent?: boolean; borderColor?: string }) => {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('');
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(true);
  const scaleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadUserData();

    // Subtle bounce animation on mount
    Animated.spring(scaleAnim, {
      toValue: 1,
      tension: 100,
      friction: 8,
      useNativeDriver: true,
    }).start();
  }, [userId]);

  const loadUserData = async () => {
    try {
      const { data } = await supabase
        .from('users')
        .select('avatar_url, username, is_verified')
        .eq('id', userId)
        .single();

      if (data) {
        setAvatarUrl(data.avatar_url);
        setUsername(data.username || '');
        setIsVerified(data.is_verified || false);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const baseColor = isScheduled ? '#FFD700' : (borderColor || '#FF69B4');
  const gradientColor = baseColor;
  const darkerColor = adjustColorBrightness(gradientColor, -20);

  return (
    <Animated.View
      style={[
        styles.avatarMarker,
        hasViewed && styles.viewedMarker,
        {
          transform: [{ scale: scaleAnim }]
        }
      ]}
    >
      <View style={styles.pinContainer}>
        {/* LinearGradient border container */}
        <LinearGradient
          colors={[gradientColor, darkerColor]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.avatarGradientBorder}
        >
          <View style={styles.avatarCircle}>
            {isLoading ? (
              <ActivityIndicator size="small" color="#FF6B9D" />
            ) : avatarUrl ? (
              <Image
                source={{ uri: avatarUrl }}
                style={styles.avatarImage}
                cachePolicy="memory"
              />
            ) : (
              <Text style={styles.avatarText}>
                {username ? username.charAt(0).toUpperCase() : '👤'}
              </Text>
            )}
          </View>
        </LinearGradient>
        {/* Friends-only lock badge */}
        {isFriendsOnly && (
          <View style={styles.lockBadge}>
            <Ionicons name="lock-closed" size={10} color="#9B59B6" />
          </View>
        )}
        {/* Personalized blip heart badge - different icon for sent vs received */}
        {isPersonalized && (
          <View style={styles.heartBadge}>
            {isPersonalizedSent ? (
              <Ionicons name="paper-plane" size={10} color="#9B59B6" />
            ) : (
              <Ionicons name="heart" size={10} color="#FF6B9D" />
            )}
          </View>
        )}
        {/* Pin point with gradient color */}
        <View style={[
          styles.pinPoint,
          { borderTopColor: gradientColor }
        ]} />
      </View>
    </Animated.View>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.blipId === nextProps.blipId &&
    prevProps.userId === nextProps.userId &&
    prevProps.hasViewed === nextProps.hasViewed &&
    prevProps.isPersonalizedSent === nextProps.isPersonalizedSent &&
    prevProps.isScheduled === nextProps.isScheduled &&
    prevProps.isFriendsOnly === nextProps.isFriendsOnly &&
    prevProps.isPersonalized === nextProps.isPersonalized &&
    prevProps.borderColor === nextProps.borderColor
  );
});

// ClusterBlipItem component for modal list
function ClusterBlipItem({ blip, onPress, likeCount }: { blip: BlipWithDistance; onPress: () => void; likeCount?: number }) {
  const [userData, setUserData] = useState<{ username: string; avatar_url: string | null; is_verified: boolean } | null>(null);
  const [commentCount, setCommentCount] = useState<number>(0);

  useEffect(() => {
    loadUserData();
  }, [blip.user_id]);

  const loadUserData = async () => {
    try {
      // Load user data
      const { data } = await supabase
        .from('users')
        .select('username, avatar_url, is_verified')
        .eq('id', blip.user_id)
        .single();

      if (data) {
        setUserData(data);
      }

      // Load comment count for this blip
      const { count } = await supabase
        .from('blip_comments')
        .select('*', { count: 'exact', head: true })
        .eq('blip_id', blip.id);

      setCommentCount(count || 0);
    } catch (error) {
      logger.error('Error loading user data:', error);
    }
  };

  return (
    <TouchableOpacity style={styles.clusterBlipItem} onPress={onPress}>
      <View style={styles.clusterBlipAvatarContainer}>
        {userData?.avatar_url ? (
          <Image
            source={{ uri: userData.avatar_url }}
            style={styles.clusterBlipAvatarImage}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.clusterBlipAvatarPlaceholder}>
            <Text style={styles.clusterBlipAvatarText}>
              {userData?.username ? userData.username.charAt(0).toUpperCase() : '👤'}
            </Text>
          </View>
        )}
      </View>
      <View style={styles.clusterBlipInfo}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={styles.clusterBlipUsername}>@{userData?.username || 'Loading...'}</Text>
          {userData?.is_verified && (
            <MaterialCommunityIcons name="check-decagram" size={14} color="#1DA1F2" />
          )}
        </View>
        <View style={styles.clusterBlipMeta}>
          <Ionicons name="eye-outline" size={14} color="#666" />
          <Text style={styles.clusterBlipViews}> {blip.views_count}</Text>
          <Text style={styles.clusterBlipDot}> • </Text>
          <Ionicons name="heart-outline" size={14} color="#FF6B9D" />
          <Text style={styles.clusterBlipLikes}> {likeCount}</Text>
          <Text style={styles.clusterBlipDot}> • </Text>
          <Ionicons name="chatbubble-outline" size={14} color="#5B7FFF" />
          <Text style={styles.clusterBlipComments}> {commentCount}</Text>
          <Text style={styles.clusterBlipDot}> • </Text>
          <Ionicons name="time-outline" size={14} color="#666" />
          <Text style={styles.clusterBlipDistance}> {formatBlipTime(blip.created_at)}</Text>
        </View>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color="#999" />
    </TouchableOpacity>
  );
}

interface LocationCoords {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

type FilterTab = 'Public' | 'Following' | 'Friends' | 'My Blips' | 'Filter';

// Helper function to get filter color
const getFilterColor = (filter: FilterTab): string => {
  switch (filter) {
    case 'Public':
      return '#5B7FFF'; // Blue
    case 'Following':
      return '#FF8C00'; // Orange
    case 'Friends':
      return '#9B59B6'; // Purple
    case 'My Blips':
      return '#2ECC71'; // Green
    case 'Filter':
      return '#5B7FFF'; // Blue (default)
    default:
      return '#5B7FFF';
  }
};

// Helper function to get marker border color based on blip category
const getMarkerBorderColor = (
  blip: BlipWithDistance,
  categoryColors: Record<string, string>,
  currentUserId?: string,
  friendIds?: string[],
  followingIds?: string[],
  activeFilter?: FilterTab
): string => {
  // Only override colors for specific relationship filters (not Public or Filter)
  if (activeFilter && activeFilter !== 'Public' && activeFilter !== 'Filter') {
    // My Blips filter - all user's blips show orange
    if (activeFilter === 'My Blips' && blip.user_id === currentUserId) {
      return '#FF228C'; // Orange (from My Blips gradient: #FF228C to #FCAC76)
    }
    // Friends filter - all friends' blips show blue
    if (activeFilter === 'Friends' && friendIds && friendIds.includes(blip.user_id)) {
      return '#40C9FF'; // Blue (from Friends gradient: #40C9FF to #E81CFF)
    }
    // Following filter - all following blips show cyan
    if (activeFilter === 'Following' && followingIds && followingIds.includes(blip.user_id)) {
      return '#6FF7E8'; // Cyan (from Following gradient: #6FF7E8 to #1F7EA1)
    }
  }

  // For Public, All, and Filter tabs, use category colors if available
  if (blip.category_id && categoryColors[blip.category_id]) {
    return categoryColors[blip.category_id];
  }

  // Fallback to relationship-based colors if no category
  // User's own private blips = Black (not public and not friends-only)
  if (blip.user_id === currentUserId && !blip.is_public && blip.visibility !== 'friends_only') {
    return '#000000'; // Black for private
  }
  // User's own public/friends-only blips = My Blips color (matches My Blips filter gradient)
  if (blip.user_id === currentUserId) {
    return '#FF228C'; // Orange (from My Blips gradient: #FF228C to #FCAC76)
  }
  // Friends = Friends color (matches Friends filter gradient)
  if (friendIds && friendIds.includes(blip.user_id)) {
    return '#40C9FF'; // Blue (from Friends gradient: #40C9FF to #E81CFF)
  }
  // Following = Following color (matches Following filter gradient)
  if (followingIds && followingIds.includes(blip.user_id)) {
    return '#6FF7E8'; // Cyan (from Following gradient: #6FF7E8 to #1F7EA1)
  }
  // Everyone else = Public color (matches Public filter gradient)
  return '#51C26F'; // Green (from Public gradient: #51C26F to #F2E901)
};

export default function MapScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user } = useAuth();
  const mapRef = useRef<MapView>(null);
  const { notification, clearNotification } = useNotificationListener();
  const [location, setLocation] = useState<LocationCoords | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blips, setBlips] = useState<BlipWithDistance[]>([]);
  const [isLoadingBlips, setIsLoadingBlips] = useState(false);
  const [blipsError, setBlipsError] = useState<string | null>(null);
  const [selectedBlip, setSelectedBlip] = useState<BlipWithDistance | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterTab>('Public');
  const [isZoomedIn, setIsZoomedIn] = useState(false);
  const [adminDrops, setAdminDrops] = useState<AdminDrop[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDebug, setShowDebug] = useState(false);
  const [showRecentlyViewed, setShowRecentlyViewed] = useState(false);

  // Toggle fade animation states
  const toggleOpacity = useRef(new Animated.Value(0.2)).current;
  const [isToggleActive, setIsToggleActive] = useState(false);
  const fadeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // New state for Figma-based UI
  const [selectedFilter, setSelectedFilter] = useState<FilterType>('public');
  const [currentNavTab, setCurrentNavTab] = useState<NavTab>('home');
  const [showMapStyleIndicator, setShowMapStyleIndicator] = useState(false);
  const mapStyleIndicatorTimeout = useRef<NodeJS.Timeout | null>(null);

  // Use shared dark mode context
  const { mapStyle, setMapStyle, isDarkMode: isUIDarkMode } = useDarkMode();

  // Get custom map style based on selection (memoized to prevent re-renders)
  const getMapStyle = useMemo(() => {
    // Handle auto mode - switch based on time of day
    if (mapStyle === 'auto') {
      return isDaytime() ? undefined : customDarkMapStyle;
    }

    switch (mapStyle) {
      case 'dark':
        return darkMapStyle;
      case 'custom':
        return customDarkMapStyle;
      case 'retro':
        return retroWaveMapStyle;
      default:
        return undefined; // Standard Google Maps style
    }
  }, [mapStyle]);

  // Get map style display name
  const getMapStyleName = (style: MapStyleType): string => {
    const styleNames = {
      'auto': 'Auto Mode',
      'standard': 'Standard',
      'dark': 'Dark Mode',
      'custom': 'Custom Dark',
      'retro': 'Retro Wave'
    };
    return styleNames[style];
  };

  // Cycle through map styles (memoized to prevent recreation)
  const cycleMapStyle = useCallback(() => {
    const styles: MapStyleType[] = ['auto', 'standard', 'dark', 'custom', 'retro'];
    const currentIndex = styles.indexOf(mapStyle);
    const nextIndex = (currentIndex + 1) % styles.length;
    setMapStyle(styles[nextIndex]);

    const styleNames = {
      'auto': 'Auto',
      'standard': 'Standard',
      'dark': 'Dark Mode',
      'custom': 'Custom Dark',
      'retro': 'Retro Wave'
    };
    logger.log(`🎨 Map style: ${styleNames[styles[nextIndex]]}`);

    // Show the map style indicator
    setShowMapStyleIndicator(true);

    // Clear existing timeout if any
    if (mapStyleIndicatorTimeout.current) {
      clearTimeout(mapStyleIndicatorTimeout.current);
    }

    // Hide after 2 seconds
    mapStyleIndicatorTimeout.current = setTimeout(() => {
      setShowMapStyleIndicator(false);
    }, 2000);
  }, [mapStyle, setMapStyle]);

  // DEBUG: Check what config is actually loaded
  const debugConfig = useMemo(() => {
    const extraConfig = Constants.expoConfig?.extra;
    return {
      supabaseUrl: extraConfig?.supabaseUrl?.substring(0, 30) || 'MISSING',
      supabaseKey: extraConfig?.supabaseAnonKey?.substring(0, 20) || 'MISSING',
      mapsKey: extraConfig?.googleMapsApiKey?.substring(0, 20) || 'MISSING',
      buildNumber: Constants.expoConfig?.ios?.buildNumber || 'unknown',
    };
  }, []);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchInputRef = useRef<TextInput>(null);
  const [mapRegion, setMapRegion] = useState(location);
  const [selectedCluster, setSelectedCluster] = useState<BlipWithDistance[] | null>(null);
  const [clusterLocation, setClusterLocation] = useState<string>('');
  const [clusterLikeCounts, setClusterLikeCounts] = useState<Record<string, number>>({});
  const [filterUserId, setFilterUserId] = useState<string | null>(params.filterUserId as string || null);
  const [filterUsername, setFilterUsername] = useState<string>(params.filterUsername as string || '');
  const [filterCategoryId, setFilterCategoryId] = useState<string | null>(params.categoryId as string || null);
  const [filterCategoryName, setFilterCategoryName] = useState<string>(params.categoryName as string || '');
  const [showSavedBlips, setShowSavedBlips] = useState<boolean>(params.showSavedBlips === 'true');
  const [savedBlipIds, setSavedBlipIds] = useState<Set<string>>(new Set());
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [clusterSortBy, setClusterSortBy] = useState<'likes' | 'newest' | 'oldest' | 'views'>('likes');
  const mapRegionDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const isInitialLoadRef = useRef(true);
  const lastFocusedBlipIdRef = useRef<string | null>(null);
  const lastFocusedDropIdRef = useRef<string | null>(null);
  const refetchDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const isUserDragRef = useRef(false); // Track if region change is from user interaction
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [categoryColors, setCategoryColors] = useState<Record<string, string>>({});

  // Handler to activate toggle (fade in) and schedule fade out
  const activateToggle = useCallback(() => {
    // Clear any existing timeout
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
    }

    // Fade in to full opacity
    setIsToggleActive(true);
    Animated.timing(toggleOpacity, {
      toValue: 1.0,
      duration: 200,
      useNativeDriver: true,
    }).start();

    // Schedule fade out after 3 seconds
    fadeTimeoutRef.current = setTimeout(() => {
      setIsToggleActive(false);
      Animated.timing(toggleOpacity, {
        toValue: 0.2,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }, 3000);
  }, [toggleOpacity]);

  // Cleanup fade timeout on unmount
  useEffect(() => {
    return () => {
      if (fadeTimeoutRef.current) {
        clearTimeout(fadeTimeoutRef.current);
      }
    };
  }, []);

  // Set activeFilter to 'Filter' when navigating with filterUserId or categoryId param
  useEffect(() => {
    if ((filterUserId && filterUsername) || (filterCategoryId && filterCategoryName) || showSavedBlips) {
      setActiveFilter('Filter');
    }
  }, [filterUserId, filterUsername, filterCategoryId, filterCategoryName, showSavedBlips]);

  // Handle focus on specific blip from notification
  // Only zoom ONCE per notification - don't re-zoom when blips array changes
  useEffect(() => {
    const focusBlipId = params.focusBlipId as string;

    // Skip if no focusBlipId or if we've already focused on this blip
    if (!focusBlipId || lastFocusedBlipIdRef.current === focusBlipId) {
      return;
    }

    if (mapRef.current) {
      // Find the blip in the list
      const targetBlip = blips.find(b => b.id === focusBlipId);

      if (targetBlip) {
        logger.log('🎯 Focusing on blip (one-time):', focusBlipId);

        // Animate map to blip location with zoom
        mapRef.current.animateToRegion({
          latitude: targetBlip.latitude,
          longitude: targetBlip.longitude,
          latitudeDelta: 0.005, // Zoomed in view
          longitudeDelta: 0.005,
        }, 1000); // 1 second animation

        // Set as selected blip to show details
        setSelectedBlip(targetBlip);

        // Mark this blip as focused so we don't focus again
        lastFocusedBlipIdRef.current = focusBlipId;
      }
    }
  }, [params.focusBlipId, blips]);

  // Handle focus on specific admin drop from notification
  // Only zoom ONCE per notification - don't re-zoom when adminDrops array changes
  useEffect(() => {
    const focusDropId = params.focusDropId as string;

    // Skip if no focusDropId or if we've already focused on this drop
    if (!focusDropId || lastFocusedDropIdRef.current === focusDropId) {
      return;
    }

    if (mapRef.current) {
      // Find the drop in the list
      const targetDrop = adminDrops.find(d => d.id === focusDropId);

      if (targetDrop) {
        logger.log('🎯 Focusing on admin drop (one-time):', focusDropId);

        // Animate map to drop location with zoom
        mapRef.current.animateToRegion({
          latitude: targetDrop.latitude,
          longitude: targetDrop.longitude,
          latitudeDelta: 0.005, // Zoomed in view
          longitudeDelta: 0.005,
        }, 1000); // 1 second animation

        // Mark this drop as focused so we don't focus again
        lastFocusedDropIdRef.current = focusDropId;
      }
    }
  }, [params.focusDropId, adminDrops]);

  // Refetch blips when Recently Viewed filter is toggled
  useEffect(() => {
    if (location && showRecentlyViewed) {
      logger.log('🕒 Recently Viewed filter activated, fetching grace period blips...');
      fetchNearbyBlips(location.latitude, location.longitude);
    } else if (location && !showRecentlyViewed) {
      // When turning off Recently Viewed, refetch normal nearby blips
      logger.log('🗺️ Recently Viewed filter deactivated, fetching nearby blips...');
      fetchNearbyBlips(location.latitude, location.longitude);
    }
  }, [showRecentlyViewed, location]);

  // Load saved blips IDs when showSavedBlips is true
  useEffect(() => {
    const loadSavedBlipIds = async () => {
      if (showSavedBlips && user) {
        try {
          const saved = await getSavedBlips();
          const ids = new Set(saved.map(b => b.id));
          setSavedBlipIds(ids);
          logger.log('🔖 [MapScreen] Loaded saved blip IDs:', ids.size);
        } catch (error) {
          logger.error('Error loading saved blips:', error);
        }
      } else {
        setSavedBlipIds(new Set());
      }
    };

    loadSavedBlipIds();
  }, [showSavedBlips, user]);

  // Log auth state on mount
  useEffect(() => {
    logger.log('🔐 [MapScreen] Component mounted. User:', user?.id || 'null');
    logger.log('🔐 [MapScreen] User object:', JSON.stringify(user, null, 2));
  }, []);

  // Cleanup: Clear map style indicator timeout on unmount
  useEffect(() => {
    return () => {
      if (mapStyleIndicatorTimeout.current) {
        clearTimeout(mapStyleIndicatorTimeout.current);
      }
    };
  }, []);

  // Log when user changes
  useEffect(() => {
    logger.log('🔐 [MapScreen] User changed:', user?.id || 'null');
  }, [user]);

  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;

    (async () => {
      // Don't proceed if user is not authenticated
      if (!user) {
        logger.log('⚠️ [MapScreen] User not authenticated, skipping location and blip fetch');
        return;
      }

      const tryGetLocation = async (retryCount = 0): Promise<Location.LocationObject | null> => {
        try {
          logger.log(`📍 Attempting to get location (attempt ${retryCount + 1}/2)...`);
          const currentLocation = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 5000,
            distanceInterval: 0,
          });
          return currentLocation;
        } catch (error) {
          logger.error(`❌ Failed to get location (attempt ${retryCount + 1}/2):`, error);
          if (retryCount < 1) {
            logger.log('🔄 Retrying location request...');
            await new Promise(resolve => setTimeout(resolve, 2000));
            return tryGetLocation(retryCount + 1);
          }
          return null;
        }
      };

      try {
        // Request location permission
        let { status } = await Location.requestForegroundPermissionsAsync();

        if (status !== 'granted') {
          logger.log('⚠️ Location permission denied, using Google fallback location');
          Alert.alert(
            'Location Access',
            'Location permission denied. Using Google headquarters as default location. You can enable location access in Settings.',
            [{ text: 'OK' }]
          );
          setLocation(FALLBACK_GOOGLE_LOCATION);
          setUserLocation({ latitude: FALLBACK_GOOGLE_LOCATION.latitude, longitude: FALLBACK_GOOGLE_LOCATION.longitude });
          fetchNearbyBlips(FALLBACK_GOOGLE_LOCATION.latitude, FALLBACK_GOOGLE_LOCATION.longitude);
          setErrorMsg(null);
          return;
        }

        // PERFORMANCE FIX: Get last known position immediately (fast, < 100ms)
        // This shows the map instantly while we wait for accurate GPS
        let lastKnownLocation = await Location.getLastKnownPositionAsync();

        // DEV OVERRIDE: Always use test location in dev mode
        const useTestLocation = __DEV__;
        if (useTestLocation) {
          logger.log('📍 DEV MODE: Using test coordinates immediately');
          lastKnownLocation = {
            coords: {
              latitude: 37.7749,
              longitude: -122.4194,
              altitude: null,
              accuracy: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: Date.now(),
          };
        }

        // If we have a last known position, set it immediately to show map
        if (lastKnownLocation) {
          const quickLocation = {
            latitude: lastKnownLocation.coords.latitude,
            longitude: lastKnownLocation.coords.longitude,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          };

          logger.log('📍 Using last known position to show map immediately:', quickLocation.latitude, quickLocation.longitude);
          setLocation(quickLocation);
          setUserLocation({ latitude: quickLocation.latitude, longitude: quickLocation.longitude });

          // Start loading data in parallel (non-blocking)
          Promise.all([
            fetchNearbyBlips(quickLocation.latitude, quickLocation.longitude),
            fetchAdminDrops(lastKnownLocation),
            user ? updateUserLocation(user.id, quickLocation.latitude, quickLocation.longitude) : Promise.resolve(),
          ]).catch(error => {
            logger.error('❌ Error loading initial data:', error);
          });
        }

        // PERFORMANCE FIX: Get accurate location in background using Balanced accuracy with retry
        // This is faster than High accuracy and good enough for most use cases
        let currentLocation = await tryGetLocation();

        // If location fetch failed after retry, use Google fallback location
        if (!currentLocation) {
          logger.log('⚠️ Failed to get user location after retry, using Google fallback location');
          Alert.alert(
            'Location Unavailable',
            'Unable to access your location. Using Google headquarters as default location. You can search for your area or enable location services.',
            [{ text: 'OK' }]
          );
          setLocation(FALLBACK_GOOGLE_LOCATION);
          setUserLocation({ latitude: FALLBACK_GOOGLE_LOCATION.latitude, longitude: FALLBACK_GOOGLE_LOCATION.longitude });
          fetchNearbyBlips(FALLBACK_GOOGLE_LOCATION.latitude, FALLBACK_GOOGLE_LOCATION.longitude);
          setErrorMsg(null);
          return;
        }

        logger.log('📍 Current location from GPS:', currentLocation.coords.latitude, currentLocation.coords.longitude);

        if (useTestLocation) {
          logger.log('📍 DEV MODE: Overriding GPS location with test coordinates');
          currentLocation = {
            ...currentLocation,
            coords: {
              ...currentLocation.coords,
              latitude: 37.7749,
              longitude: -122.4194,
            },
          };
        }

        const newLocation = {
          latitude: currentLocation.coords.latitude,
          longitude: currentLocation.coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };

        // PERFORMANCE OPTIMIZATION: Update location with accurate GPS position (if significantly different)
        // Use 0.01 degree threshold (~1.1km) to avoid unnecessary refetches on small GPS drift
        // This matches the cache key rounding in getNearbyBlips for consistency
        const hasLocationChanged = !lastKnownLocation ||
          Math.abs(lastKnownLocation.coords.latitude - currentLocation.coords.latitude) > 0.01 ||
          Math.abs(lastKnownLocation.coords.longitude - currentLocation.coords.longitude) > 0.01;

        if (hasLocationChanged) {
          logger.log('📍 Significant location change detected, updating position and refetching data');
          setLocation(newLocation);
          setUserLocation({ latitude: currentLocation.coords.latitude, longitude: currentLocation.coords.longitude });

          // Refetch blips with accurate location (non-blocking)
          Promise.all([
            fetchNearbyBlips(currentLocation.coords.latitude, currentLocation.coords.longitude),
            fetchAdminDrops(currentLocation),
            user ? updateUserLocation(user.id, currentLocation.coords.latitude, currentLocation.coords.longitude) : Promise.resolve(),
          ]).catch(error => {
            logger.error('❌ Error updating with accurate location:', error);
          });
        } else {
          logger.log('📍 Location change < 1km, skipping refetch (will use cached data)');
        }

        // Load user avatar and username in parallel (non-blocking)
        if (user) {
          (async () => {
            try {
              const { data, error } = await supabase
                .from('users')
                .select('avatar_url, username')
                .eq('id', user.id)
                .single();

              if (error) {
                logger.error('❌ Error loading avatar and username:', error);
                return;
              }

              logger.log('📸 Avatar URL from DB:', data?.avatar_url || 'null');
              logger.log('👤 Username from DB:', data?.username || 'null');

              if (data?.avatar_url) {
                setUserAvatar(data.avatar_url);
              } else {
                logger.log('⚠️ No avatar_url found for user');
              }

              if (data?.username) {
                setUsername(data.username);
              } else {
                logger.log('⚠️ No username found for user');
              }
            } catch (err) {
              logger.error('❌ Exception loading user data:', err);
            }
          })();
        }

        // Start watching location for continuous updates with optimized settings
        // SKIP location watcher in dev mode when using test location
        if (!useTestLocation) {
          let lastDistanceCalcTime = 0;
          const DISTANCE_CALC_DEBOUNCE = 2000; // Debounce distance calculations to every 2 seconds

          locationSubscription = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.Balanced,
              timeInterval: 30000, // Update every 30 seconds for better battery life (was 10s)
              distanceInterval: 100, // Or when user moves 100 meters (was 50m)
            },
            (newPosition) => {
              const updatedLocation = {
                latitude: newPosition.coords.latitude,
                longitude: newPosition.coords.longitude,
                latitudeDelta: 0.01,
                longitudeDelta: 0.01,
              };

              setLocation(updatedLocation);
              setUserLocation({ latitude: newPosition.coords.latitude, longitude: newPosition.coords.longitude });

              // Track user's location for nearby friend notifications
              if (user) {
                updateUserLocation(user.id, newPosition.coords.latitude, newPosition.coords.longitude);
              }

              // Debounce distance calculations to reduce CPU usage
              const now = Date.now();
              if (now - lastDistanceCalcTime < DISTANCE_CALC_DEBOUNCE) {
                return;
              }
              lastDistanceCalcTime = now;

              // Recalculate distances for all blips
              setBlips(currentBlips => {
                return currentBlips.map(blip => {
                  // Calculate distance using Haversine formula
                  const R = 6371e3; // Earth's radius in meters
                  const φ1 = (newPosition.coords.latitude * Math.PI) / 180;
                  const φ2 = (blip.latitude * Math.PI) / 180;
                  const Δφ = ((blip.latitude - newPosition.coords.latitude) * Math.PI) / 180;
                  const Δλ = ((blip.longitude - newPosition.coords.longitude) * Math.PI) / 180;

                  const a =
                    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
                    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
                  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                  const distance_meters = R * c;

                  return {
                    ...blip,
                    distance_meters,
                  };
                });
              });
            }
          );
        } else {
          logger.log('📍 Skipping location watcher in dev mode (using test location)');
        }
      } catch (error) {
        logger.error('❌ Unexpected error getting location:', error);
        logger.log('⚠️ Using Google fallback location due to error');
        Alert.alert(
          'Location Error',
          'An error occurred while accessing location. Using Google headquarters as default location.',
          [{ text: 'OK' }]
        );
        setLocation(FALLBACK_GOOGLE_LOCATION);
        setUserLocation({ latitude: FALLBACK_GOOGLE_LOCATION.latitude, longitude: FALLBACK_GOOGLE_LOCATION.longitude });
        fetchNearbyBlips(FALLBACK_GOOGLE_LOCATION.latitude, FALLBACK_GOOGLE_LOCATION.longitude);
        setErrorMsg(null);
      }
    })();

    // Cleanup location subscription on unmount
    return () => {
      if (locationSubscription) {
        locationSubscription.remove();
      }
      // Clear any pending debounce timeouts
      if (mapRegionDebounceRef.current) {
        clearTimeout(mapRegionDebounceRef.current);
        mapRegionDebounceRef.current = null;
      }
    };
  }, [user]); // Re-run when user becomes available

  // Refresh blips when screen comes into focus (but NOT when filter changes)
  useFocusEffect(
    React.useCallback(() => {
      logger.log('🔄 Map screen focused');

      // Skip fetch on initial load (already fetched in main useEffect)
      if (isInitialLoadRef.current) {
        logger.log('🔄 Skipping fetch on initial load');
        isInitialLoadRef.current = false;
      } else if (location) {
        // Only fetch when returning to the screen, not on initial load
        logger.log('🔄 Refetching blips on screen focus');
        fetchNearbyBlips(location.latitude, location.longitude);

        // Also refetch admin drops
        if (userLocation) {
          fetchAdminDrops({
            coords: {
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
            }
          } as Location.LocationObject);
        }
      }

      // Reset zoom state when returning to map
      logger.log('🔄 Resetting isZoomedIn to false');
      setIsZoomedIn(false);
      // Load unread notifications count
      loadUnreadCount();
      // Reload user avatar
      loadUserAvatar();
      // Load relationships for color-coding markers
      loadRelationships();
    }, [location]) // Removed activeFilter dependency
  );

  // Subscribe to real-time updates for notification count
  useEffect(() => {
    if (!user) return;

    const getUserBlipIds = async () => {
      const { data: userBlips } = await supabase
        .from('blips')
        .select('id')
        .eq('user_id', user.id);
      return userBlips?.map(b => b.id) || [];
    };

    const setupSubscriptions = async () => {
      const blipIds = await getUserBlipIds();
      if (blipIds.length === 0) return;

      // Subscribe to new likes on user's blips
      const likesChannel = supabase
        .channel('notification_updates')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'blip_likes',
            filter: `blip_id=in.(${blipIds.join(',')})`,
          },
          () => {
            loadUnreadCount();
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'followers',
            filter: `following_id=eq.${user.id}`,
          },
          () => {
            loadUnreadCount();
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'friend_requests',
            filter: `receiver_id=eq.${user.id}`,
          },
          () => {
            loadUnreadCount();
          }
        )
        .subscribe();

      return () => {
        likesChannel.unsubscribe();
      };
    };

    setupSubscriptions();
  }, [user]);

  // Subscribe to real-time updates for badge counts
  useEffect(() => {
    if (!user) return;

    logger.log('🔔 [Realtime] Setting up badge count subscriptions for user:', user.id);

    // Subscribe to all notification-related tables for real-time badge updates
    const notificationsChannel = supabase
      .channel('badge_updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
        },
        (payload) => {
          logger.log('🔔 [Realtime] Messages table changed:', payload);
          loadUnreadCount();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversations',
        },
        (payload) => {
          logger.log('🔔 [Realtime] Conversations table changed:', payload);
          loadUnreadCount();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'blip_likes',
        },
        (payload) => {
          logger.log('🔔 [Realtime] Blip_likes table changed:', payload);
          loadUnreadCount();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'followers',
        },
        (payload) => {
          logger.log('🔔 [Realtime] Followers table changed:', payload);
          loadUnreadCount();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friend_requests',
        },
        (payload) => {
          logger.log('🔔 [Realtime] Friend_requests table changed:', payload);
          loadUnreadCount();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'blip_comments',
        },
        (payload) => {
          logger.log('🔔 [Realtime] Blip_comments table changed:', payload);
          loadUnreadCount();
        }
      )
      .subscribe((status) => {
        logger.log('🔔 [Realtime] Subscription status:', status);
      });

    return () => {
      logger.log('🔔 [Realtime] Cleaning up badge count subscriptions');
      notificationsChannel.unsubscribe();
    };
  }, [user]);

  // Subscribe to real-time blip changes (for scheduled blips becoming active)
  // Uses 3-second debounce to prevent rapid-fire refetches and reduce database egress
  useEffect(() => {
    if (!location) return;

    const blipsChannel = supabase
      .channel('blips_updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'blips',
        },
        () => {
          // Debounce refetch - wait 3 seconds before refetching
          // Prevents rapid-fire refetches when multiple blips change
          logger.log('🔄 Blip change detected, scheduling refresh in 3s...');

          // Clear any existing timeout
          if (refetchDebounceRef.current) {
            clearTimeout(refetchDebounceRef.current);
          }

          // Set new timeout for 3 seconds
          refetchDebounceRef.current = setTimeout(() => {
            logger.log('🔄 Debounce complete, refreshing map...');
            fetchNearbyBlips(location.latitude, location.longitude);
          }, 3000);
        }
      )
      .subscribe();

    return () => {
      blipsChannel.unsubscribe();
      // Clean up any pending timeouts when effect unmounts
      if (refetchDebounceRef.current) {
        clearTimeout(refetchDebounceRef.current);
      }
    };
  }, [location, activeFilter]);

  // Removed polling interval - relying solely on real-time subscription for scheduled blips

  const loadUserAvatar = useCallback(async () => {
    if (user) {
      logger.log('🔐 [loadUserAvatar] Loading avatar for user:', user.id);
      const { data, error } = await supabase
        .from('users')
        .select('avatar_url, username')
        .eq('id', user.id)
        .maybeSingle();

      if (error) {
        logger.error('❌ [loadUserAvatar] Error loading avatar:', error);
        return;
      }

      if (!data) {
        logger.warn('⚠️ [loadUserAvatar] No user profile found - user record missing in users table');
        return;
      }

      logger.log('📸 [loadUserAvatar] Avatar URL from DB:', data?.avatar_url || 'null');
      logger.log('👤 [loadUserAvatar] Username from DB:', data?.username || 'null');

      if (data?.avatar_url) {
        setUserAvatar(data.avatar_url);
      } else {
        logger.log('⚠️ [loadUserAvatar] No avatar_url found for user');
      }

      if (data?.username) {
        setUsername(data.username);
      } else {
        logger.log('⚠️ [loadUserAvatar] No username found for user');
      }
    } else {
      logger.log('❌ [loadUserAvatar] No authenticated user');
    }
  }, [user]);

  const loadRelationships = useCallback(async () => {
    if (!user) return;

    try {
      // Batch query: Load friends and following in parallel
      const [friendRequestsResult, followingResult] = await Promise.all([
        supabase
          .from('friend_requests')
          .select('sender_id, receiver_id')
          .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
          .eq('status', 'accepted'),
        supabase
          .from('followers')
          .select('following_id')
          .eq('follower_id', user.id)
      ]);

      const friends = friendRequestsResult.data?.map(req =>
        req.sender_id === user.id ? req.receiver_id : req.sender_id
      ) || [];
      setFriendIds(friends);

      const followingList = followingResult.data?.map(f => f.following_id) || [];
      setFollowingIds(followingList);

      logger.log('👥 Loaded relationships - Friends:', friends.length, 'Following:', followingList.length);
    } catch (error) {
      logger.error('Error loading relationships:', error);
    }
  }, [user]);

  // Batch load like counts when cluster opens
  useEffect(() => {
    if (!selectedCluster) {
      setClusterLikeCounts({});
      return;
    }

    const loadAllLikeCounts = async () => {
      try {
        const blipIds = selectedCluster.map(b => b.id);
        const { data } = await supabase
          .from('blip_likes')
          .select('blip_id')
          .in('blip_id', blipIds);

        // Count likes for each blip
        const counts: Record<string, number> = {};
        blipIds.forEach(id => counts[id] = 0);
        data?.forEach(like => {
          counts[like.blip_id] = (counts[like.blip_id] || 0) + 1;
        });

        setClusterLikeCounts(counts);
      } catch (error) {
        logger.error('Error loading cluster like counts:', error);
      }
    };

    loadAllLikeCounts();
  }, [selectedCluster]);

  const handleSearch = async (text: string) => {
    setSearchQuery(text);

    if (text.length < 3) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }

    try {
      const apiKey = getGoogleMapsApiKey();
      // Use Google Places Autocomplete API
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(
          text
        )}&key=${apiKey}`
      );

      const data = await response.json();

      if (data.predictions) {
        setSearchResults(data.predictions);
        setShowSearchResults(true);
      }
    } catch (error) {
      logger.error('Error searching location:', error);
    }
  };

  const handleSelectLocation = async (placeId: string, description: string) => {
    try {
      // Dismiss keyboard
      Keyboard.dismiss();

      const apiKey = getGoogleMapsApiKey();
      // Get place details to get coordinates
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&key=${apiKey}`
      );

      const data = await response.json();

      if (data.result?.geometry?.location) {
        const { lat, lng } = data.result.geometry.location;
        const placeTypes = data.result?.types || [];

        // Determine zoom level based on place type
        // Cities get zoomed out, specific addresses/businesses get zoomed in
        let latDelta = 0.05;
        let lngDelta = 0.05;

        // Check if it's a specific address or business (not a city/general area)
        const isSpecificLocation = placeTypes.some((type: string) =>
          [
            'street_address',
            'premise',
            'establishment',
            'point_of_interest',
            'store',
            'restaurant',
            'cafe',
            'bar',
            'shopping_mall',
            'park'
          ].includes(type)
        );

        const isGeneralArea = placeTypes.some((type: string) =>
          [
            'locality',
            'administrative_area_level_1',
            'administrative_area_level_2',
            'country',
            'postal_code'
          ].includes(type)
        );

        // Zoom in for specific locations, zoom out for cities/areas
        if (isSpecificLocation && !isGeneralArea) {
          latDelta = 0.0005; // Match the drop blip zoom level
          lngDelta = 0.0005;
        }

        const newLocation = {
          latitude: lat,
          longitude: lng,
          latitudeDelta: latDelta,
          longitudeDelta: lngDelta,
        };

        setLocation(newLocation);
        mapRef.current?.animateToRegion(newLocation, 600);

        // Fetch blips at new location
        await fetchNearbyBlips(lat, lng);

        // Clear search
        setSearchQuery(description);
        setShowSearchResults(false);
      }
    } catch (error) {
      logger.error('Error selecting location:', error);
    }
  };

  const loadUnreadCount = useCallback(async () => {
    if (!user) return;

    try {
      const { notifications, messages } = await getUnreadCounts(user.id);
      setUnreadCount(notifications);
      setUnreadMessagesCount(messages);
    } catch (error) {
      logger.error('Error loading unread count:', error);
    }
  }, [user]);

  const fetchNearbyBlips = useCallback(async (lat: number, lng: number) => {
    setIsLoadingBlips(true);
    setBlipsError(null);

    // Add timeout to prevent infinite loading
    const timeoutId = setTimeout(() => {
      setBlipsError('Request timed out. Please check your connection and try again.');
      setIsLoadingBlips(false);
    }, 15000); // 15 second timeout

    try {
      // If Recently Viewed filter is active, fetch grace period blips
      if (showRecentlyViewed) {
        logger.log('📍 Loading recently viewed blips (grace period)...');
        const recentlyViewedBlips = await getRecentlyViewedBlips();
        clearTimeout(timeoutId);
        logger.log('[fetchNearbyBlips] Recently viewed blips loaded:', recentlyViewedBlips.length);
        setBlips(recentlyViewedBlips);
        setBlipsError(null);
        setIsLoadingBlips(false);
        return;
      }

      // If category filter is active, fetch ALL blips for that category (no time/view limits - blips live forever!)
      if (filterCategoryId) {
        logger.log('📍 Loading ALL blips for category:', filterCategoryId, filterCategoryName);
        const categoryBlips = await getBlipsByCategory(filterCategoryId, lat, lng, 50000);
        clearTimeout(timeoutId);
        logger.log('[fetchNearbyBlips] Category blips loaded:', categoryBlips.length);
        setBlips(categoryBlips);
        setBlipsError(null);
        setIsLoadingBlips(false);
        return;
      }

      // Fetch ALL nearby blips without filtering
      // Filtering will be done synchronously in render
      const nearbyBlips = await getNearbyBlips(lat, lng, 50000); // Get all blips within 50km radius
      clearTimeout(timeoutId); // Clear timeout if successful
      logger.log('📍 Fetched ALL blips from DB:', nearbyBlips.length);

      // CRITICAL FIX: Check if getNearbyBlips silently failed and returned empty array
      if (nearbyBlips.length === 0) {
        logger.warn('⚠️ No blips returned - could be empty result or silent error');
      }

      // Load all categories to get colors
      const { data: categories, error: categoriesError } = await supabase
        .from('categories')
        .select('id, color');

      if (!categoriesError && categories) {
        const colorMap: Record<string, string> = {};
        categories.forEach(cat => {
          colorMap[cat.id] = cat.color;
        });
        setCategoryColors(colorMap);
        logger.log('📁 Loaded', categories.length, 'category colors');
      }

      // Store all blips without filtering
      setBlips(nearbyBlips);
      setBlipsError(null);
    } catch (error) {
      clearTimeout(timeoutId); // Clear timeout on error
      logger.error('❌ Error fetching nearby blips:', error);
      const errorMessage = 'Unable to load blips. Please check your internet connection and try again.';
      setBlipsError(errorMessage);

      // Show user-friendly error message
      Alert.alert(
        'Connection Issue',
        errorMessage,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Retry',
            onPress: () => fetchNearbyBlips(lat, lng)
          }
        ]
      );
    } finally {
      clearTimeout(timeoutId); // Always clear timeout
      setIsLoadingBlips(false);
    }
  }, [showRecentlyViewed, filterCategoryId, filterCategoryName]); // Refetch when Recently Viewed filter or category filter changes

  // Fetch admin drops
  const fetchAdminDrops = async (currentLocation: Location.LocationObject) => {
    try {
      // Use same radius as blips search (50km)
      const drops = await getAdminDropsNearLocation(
        currentLocation.coords.latitude,
        currentLocation.coords.longitude,
        50000 // 50km radius
      );
      logger.log('✅ [fetchAdminDrops] Fetched admin drops:', drops.length);
      setAdminDrops(drops);
    } catch (error) {
      logger.error('Error fetching admin drops:', error);
    }
  };

  // Filter blips synchronously based on active filter
  const filteredBlips = useMemo(() => {
    logger.log('🔍 Filtering blips. Total:', blips.length, 'Filter:', activeFilter, 'Recently Viewed:', showRecentlyViewed);

    // Helper function to check if a personalized blip should always be shown
    // Personalized blips are already filtered by backend to only include blips where user is recipient or creator
    // So any personalized blip in the array should be shown regardless of other filters
    const isPersonalizedForUser = (blip: any) => {
      return blip.is_personalized === true && user;
    };

    // If Recently Viewed filter is active, show only grace period blips
    if (showRecentlyViewed) {
      // Filter to show only blips viewed 1-7 days ago (already filtered by backend)
      // The blips array should already contain these if we're calling getRecentlyViewedBlips
      logger.log('🕒 Showing recently viewed blips (1-7 days grace period)');
      return blips;
    }

    // If filterCategoryId is set, filter by category first
    let categoryFilteredBlips = blips;
    if (filterCategoryId) {
      categoryFilteredBlips = blips.filter(blip => blip.category_id === filterCategoryId);
      logger.log('🔍 After category filter:', categoryFilteredBlips.length, 'Category:', filterCategoryName);
    }

    // If showSavedBlips is set, show only saved blips
    if (showSavedBlips && savedBlipIds.size > 0) {
      const filtered = categoryFilteredBlips.filter(blip => savedBlipIds.has(blip.id));
      logger.log('🔖 After saved blips filter:', filtered.length);
      return filtered;
    }

    // If filterUserId is set, show only that user's blips (from category-filtered set)
    if (filterUserId) {
      const filtered = categoryFilteredBlips.filter(blip => blip.user_id === filterUserId);
      logger.log('🔍 After filterUserId:', filtered.length);
      return filtered;
    }

    // Otherwise apply regular filters (to category-filtered set)
    // IMPORTANT: Always include personalized blips regardless of filter
    if (activeFilter === 'My Blips' && user) {
      const filtered = categoryFilteredBlips.filter(blip =>
        blip.user_id === user.id || isPersonalizedForUser(blip)
      );
      logger.log('🔍 After My Blips filter:', filtered.length);
      return filtered;
    }

    if (activeFilter === 'Following' && user) {
      const filtered = categoryFilteredBlips.filter(blip =>
        followingIds.includes(blip.user_id) || isPersonalizedForUser(blip)
      );
      logger.log('🔍 After Following filter:', filtered.length);
      return filtered;
    }

    if (activeFilter === 'Friends' && user) {
      const filtered = categoryFilteredBlips.filter(blip =>
        friendIds.includes(blip.user_id) || isPersonalizedForUser(blip)
      );
      logger.log('🔍 After Friends filter:', filtered.length);
      return filtered;
    }

    // Public filter shows everything (from category-filtered set)
    logger.log('🔍 Public filter - showing all blips:', categoryFilteredBlips.length);
    return categoryFilteredBlips;
  }, [blips, activeFilter, filterUserId, filterCategoryId, filterCategoryName, showSavedBlips, savedBlipIds, showRecentlyViewed, user, friendIds, followingIds]);

  // Simple clustering based on proximity
  const clusteredMarkers = useMemo(() => {
    logger.log('🗺️ [clusteredMarkers] Creating markers for filtered blips:', filteredBlips.length);
    logger.log('🗺️ [clusteredMarkers] First blip sample:', filteredBlips.length > 0 ? {
      id: filteredBlips[0].id,
      lat: filteredBlips[0].latitude,
      lng: filteredBlips[0].longitude,
      distance_meters: filteredBlips[0].distance_meters,
    } : 'No blips');

    const CLUSTER_DISTANCE = 0.0002; // Adjust this to control clustering sensitivity
    const processed = new Set<string>();
    const clusters: Array<{ lat: number; lng: number; count: number; blips: BlipWithDistance[] }> = [];
    const singles: BlipWithDistance[] = [];

    filteredBlips.forEach((blip) => {
      if (processed.has(blip.id)) return;

      const nearby = filteredBlips.filter((other) => {
        if (other.id === blip.id || processed.has(other.id)) return false;
        const dist = Math.sqrt(
          Math.pow(blip.latitude - other.latitude, 2) +
          Math.pow(blip.longitude - other.longitude, 2)
        );
        return dist < CLUSTER_DISTANCE;
      });

      if (nearby.length > 0) {
        const all = [blip, ...nearby];
        const avgLat = all.reduce((sum, b) => sum + b.latitude, 0) / all.length;
        const avgLng = all.reduce((sum, b) => sum + b.longitude, 0) / all.length;
        clusters.push({ lat: avgLat, lng: avgLng, count: all.length, blips: all });
        all.forEach((b) => processed.add(b.id));
      } else {
        singles.push(blip);
        processed.add(blip.id);
      }
    });

    logger.log('🗺️ Clusters:', clusters.length, 'Singles:', singles.length);
    return { clusters, singles };
  }, [filteredBlips]);

  const handleDropBlip = async () => {
    if (!mapRef.current) {
      logger.log('🔴 No map ref available');
      return;
    }

    logger.log('🎯 Drop blip pressed. Current isZoomedIn:', isZoomedIn);

    // Heavy impact haptic feedback for drop blip action
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    if (!isZoomedIn) {
      logger.log('📍 Not zoomed in, getting current location...');

      // Get current location
      let currentLocation = await Location.getCurrentPositionAsync({});
      logger.log('📍 Got location:', currentLocation.coords.latitude, currentLocation.coords.longitude);

      // Update location state
      const newLocation = {
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        latitudeDelta: 0.0005, // Very very close zoom
        longitudeDelta: 0.0005,
      };
      setLocation(newLocation);
      setUserLocation({ latitude: currentLocation.coords.latitude, longitude: currentLocation.coords.longitude });

      logger.log('🔍 Animating to very close zoom...');
      // Zoom in very close to user's exact location
      mapRef.current.animateToRegion(newLocation, 400);

      // Mark as zoomed in to enlarge button
      setTimeout(() => {
        logger.log('✅ Setting isZoomedIn to true');
        setIsZoomedIn(true);
      }, 400);
    } else {
      logger.log('📸 Already zoomed in, navigating to camera...');
      // Already zoomed in, go to camera
      router.push('/blip/record');
    }
  };

  const handleHomePress = async () => {
    if (!mapRef.current) return;

    // Get current location
    let currentLocation = await Location.getCurrentPositionAsync({});

    const newLocation = {
      latitude: currentLocation.coords.latitude,
      longitude: currentLocation.coords.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    // Update location state
    setLocation(newLocation);
    setUserLocation({ latitude: currentLocation.coords.latitude, longitude: currentLocation.coords.longitude });

    // Zoom to current location
    mapRef.current.animateToRegion(newLocation, 400);

    // Reset button to normal size
    setIsZoomedIn(false);

    // Refresh blips at new location
    await fetchNearbyBlips(currentLocation.coords.latitude, currentLocation.coords.longitude);

    // Fetch admin drops at new location
    await fetchAdminDrops(currentLocation);
  };

  const handleBlipPress = async (blip: BlipWithDistance) => {
    // Light impact haptic feedback for marker press
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Get user info for the blip
    const { data: userData } = await supabase
      .from('users')
      .select('id, username')
      .eq('id', blip.user_id)
      .single();

    // Recalculate distance using current location (handles test location override)
    let distance = blip.distance_meters;
    if (location && userLocation) {
      const R = 6371e3; // Earth's radius in meters
      const φ1 = (userLocation.latitude * Math.PI) / 180;
      const φ2 = (blip.latitude * Math.PI) / 180;
      const Δφ = ((blip.latitude - userLocation.latitude) * Math.PI) / 180;
      const Δλ = ((blip.longitude - userLocation.longitude) * Math.PI) / 180;

      const a =
        Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      distance = R * c;

      logger.log('📍 Recalculated distance for blip viewer:', distance, 'meters');
    }

    router.push({
      pathname: '/blip/viewer',
      params: {
        blipId: blip.id,
        videoUrl: blip.video_url,
        distance: distance.toString(),
        viewCount: blip.views_count.toString(),
        userId: blip.user_id, // Use blip.user_id directly instead of userData?.id
        username: userData?.username || '',
        blipLatitude: blip.latitude.toString(),
        blipLongitude: blip.longitude.toString(),
        createdAt: blip.created_at,
      },
    });
  };

  if (!user) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color="#FF6B9D" />
        <Text style={styles.loadingText}>Authenticating...</Text>
      </View>
    );
  }

  if (!location) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color="#FF6B9D" />
        <Text style={styles.loadingText}>Loading map...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        customMapStyle={getMapStyle}
        initialRegion={location}
        showsUserLocation={!__DEV__}
        showsMyLocationButton={false}
        onPanDrag={() => {
          // User is manually dragging the map
          isUserDragRef.current = true;
        }}
        onRegionChangeComplete={(region) => {
          setMapRegion(region);

          // Reset zoom state ONLY when user manually moves/zooms the map
          // Do NOT reset when location automatically updates (blue dot moving)
          if (isZoomedIn && isUserDragRef.current) {
            logger.log('🔄 User manually moved map, resetting isZoomedIn to false');
            setIsZoomedIn(false);
          }

          // Reset the flag after processing
          isUserDragRef.current = false;

          // Debounce blip fetching to avoid excessive API calls when user is panning/zooming
          if (mapRegionDebounceRef.current) {
            clearTimeout(mapRegionDebounceRef.current);
          }

          mapRegionDebounceRef.current = setTimeout(() => {
            // DEV OVERRIDE: Always use test location in dev mode
            let fetchLat = region.latitude;
            let fetchLng = region.longitude;
            if (__DEV__) {
              logger.log('📍 DEV MODE: Using test location for region change');
              // San Francisco coordinates
              fetchLat = 37.7749;
              fetchLng = -122.4194;
            }

            logger.log('🗺️ [MapView] Map region changed, fetching blips at:', fetchLat, fetchLng);
            fetchNearbyBlips(fetchLat, fetchLng);
          }, 1000); // 1 second debounce
        }}
        onPress={() => {
          Keyboard.dismiss();
          setShowSearchResults(false);
        }}
      >
        {/* Cluster markers */}
        {clusteredMarkers.clusters.map((cluster, index) => (
          <Marker
            key={`cluster-${cluster.blips.map(b => b.id).sort().join('-')}`}
            coordinate={{
              latitude: cluster.lat,
              longitude: cluster.lng,
            }}
            onPress={async () => {
              // Light impact haptic feedback for cluster press
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

              // Get location name from coordinates
              try {
                const apiKey = getGoogleMapsApiKey();
                const response = await fetch(
                  `https://maps.googleapis.com/maps/api/geocode/json?latlng=${cluster.lat},${cluster.lng}&key=${apiKey}`
                );
                const data = await response.json();
                if (data.results && data.results.length > 0) {
                  // Get the most specific address
                  const address = data.results[0].formatted_address;
                  setClusterLocation(address);
                } else {
                  setClusterLocation('Unknown Location');
                }
              } catch (error) {
                setClusterLocation('Unknown Location');
              }
              setSelectedCluster(cluster.blips);
            }}
          >
            <ClusterMarker count={cluster.count} blips={cluster.blips} />
          </Marker>
        ))}

        {/* Individual blip markers */}
        {clusteredMarkers.singles.map((blip) => (
          <Marker
            key={blip.id}
            coordinate={{
              latitude: blip.latitude,
              longitude: blip.longitude,
            }}
            onPress={() => handleBlipPress(blip)}
            accessibilityLabel={`Blip marker${blip.has_viewed ? ', already viewed' : ''}${blip.is_scheduled ? ', scheduled' : ''}${blip.visibility === 'friends_only' ? ', friends only' : ''}${(blip as any).is_personalized ? ', personalized' : ''}`}
            accessibilityHint="Tap to view this blip"
          >
            <BlipMarker
              blipId={blip.id}
              userId={blip.user_id}
              hasViewed={blip.has_viewed}
              isScheduled={blip.is_scheduled}
              isFriendsOnly={blip.visibility === 'friends_only'}
              isPersonalized={(blip as any).is_personalized}
              isPersonalizedSent={(blip as any).is_personalized && blip.user_id === user?.id}
              borderColor={getMarkerBorderColor(blip, categoryColors, user?.id, friendIds, followingIds, activeFilter)}
            />
          </Marker>
        ))}

        {/* Admin Drop Markers */}
        {adminDrops.map((drop) => (
          <Marker
            key={`admin-drop-${drop.id}`}
            coordinate={{
              latitude: drop.latitude,
              longitude: drop.longitude,
            }}
            onPress={() => {
              logger.log('🎯 Admin drop clicked:', drop.id, drop.media_url);

              // Navigate to blip viewer with admin drop data
              router.push({
                pathname: '/blip/viewer',
                params: {
                  blipId: drop.id,
                  videoUrl: drop.media_url || '',
                  blipLatitude: drop.latitude.toString(),
                  blipLongitude: drop.longitude.toString(),
                  userId: 'admin',
                  username: 'Blips',
                  distance: '0',
                  createdAt: drop.created_at,
                  isRemoteAccess: 'false',
                  dropRadius: drop.radius.toString(), // Custom radius for admin drops (in feet)
                },
              });
            }}
          >
            <View style={{
              backgroundColor: drop.drop_type === 'coin' ? '#FFD700' : drop.drop_type === 'event' ? '#FF1493' : '#00D4FF',
              padding: 12,
              borderRadius: 25,
              borderWidth: 3,
              borderColor: '#fff',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.3,
              shadowRadius: 4,
              elevation: 5,
            }}>
              <Ionicons name={drop.icon_type as any || 'gift'} size={24} color="#fff" />
            </View>
          </Marker>
        ))}

        {/* Custom user location marker (only in dev mode) */}
        {__DEV__ && userLocation && (
          <Marker
            coordinate={userLocation}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={styles.userLocationMarker}>
              <View style={styles.userLocationDot} />
              <View style={styles.userLocationRing} />
            </View>
          </Marker>
        )}
      </MapView>

      {/* New Figma UI: SearchBar */}
      <SearchBar
        value={searchQuery}
        onChangeText={(text) => {
          setSearchQuery(text);
          handleSearch(text);
        }}
        placeholder="Search by City"
        isDarkMode={isUIDarkMode}
      />

      {/* MapHeader with Chat and Notification icons */}
      <MapHeader
        notificationCount={unreadCount}
        messageCount={unreadMessagesCount}
        mapStyle={mapStyle}
        onMapStylePress={cycleMapStyle}
        isDarkMode={isUIDarkMode}
        onChatPress={() => router.push('/tabs/messages')}
        onNotificationPress={() => {
          router.push('/tabs/notifications');
          setUnreadCount(0);
        }}
      />

      {/* Map Style Indicator */}
      {showMapStyleIndicator && (
        <View style={styles.mapStyleIndicator}>
          <LinearGradient
            colors={['#1F1F1F', '#2A2A2A']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.mapStyleIndicatorContent}
          >
            <Text style={styles.mapStyleIndicatorText}>
              {getMapStyleName(mapStyle)}
            </Text>
          </LinearGradient>
        </View>
      )}

      {/* Search Results Dropdown */}
      {showSearchResults && searchResults.length > 0 && (
        <View style={styles.searchResultsContainer}>
          <FlatList
            data={searchResults}
            keyExtractor={(item) => item.place_id}
            style={styles.searchResultsList}
            keyboardShouldPersistTaps="always"
            removeClippedSubviews={true}
            maxToRenderPerBatch={10}
            windowSize={5}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.searchResultItem}
                onPress={() => handleSelectLocation(item.place_id, item.description)}
                activeOpacity={0.7}
                delayPressIn={0}
              >
                <MaterialCommunityIcons name="map-marker" size={20} color="#FF6B9D" />
                <Text style={styles.searchResultText}>{item.description}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}

      {/* New Figma UI: FilterTabs */}
      <FilterTabs
        selectedFilter={selectedFilter}
        onFilterChange={(filter) => {
          setSelectedFilter(filter);

          // Map new FilterType to old FilterTab for backwards compatibility
          const filterMap: Record<FilterType, FilterTab> = {
            'public': 'Public',
            'followers': 'Following',
            'friends': 'Friends',
            'myBlips': 'My Blips',
            'filter': 'Filter',
          };
          setActiveFilter(filterMap[filter]);

          // Clear user and category filters when clicking regular filters
          if (filter !== 'filter') {
            setFilterUserId(null);
            setFilterUsername('');
            setFilterCategoryId(null);
            setFilterCategoryName('');
          }
        }}
        isDarkMode={isUIDarkMode}
      />

      {/* Blip View Mode Toggle - New vs Recently Viewed */}
      <TouchableOpacity
        activeOpacity={1}
        onPress={activateToggle}
        style={styles.blipModeToggle}
      >
        <Animated.View style={[
          {
            backgroundColor: isUIDarkMode ? 'rgba(42, 42, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)',
            opacity: toggleOpacity,
            flex: 1,
            flexDirection: 'row',
            borderRadius: 12,
            padding: 3,
          }
        ]}>
          <TouchableOpacity
              style={[
                styles.toggleOption,
                !showRecentlyViewed && styles.toggleOptionActive,
              ]}
              onPress={() => {
                if (showRecentlyViewed) {
                  setShowRecentlyViewed(false);
                }
              }}
              activeOpacity={0.7}
              disabled={!isToggleActive}
            >
              {!showRecentlyViewed && (
                <LinearGradient
                  colors={['#FF6B9D', '#FFA06B']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.toggleActiveBackground}
                />
              )}
              <MaterialCommunityIcons
                name="star-outline"
                size={16}
                color={!showRecentlyViewed ? '#fff' : (isUIDarkMode ? '#666' : '#999')}
                style={{ zIndex: 1 }}
              />
              <Text style={[
                styles.toggleText,
                { color: !showRecentlyViewed ? '#fff' : (isUIDarkMode ? '#666' : '#999') },
                { zIndex: 1 }
              ]}>
                New Blips
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.toggleOption,
                showRecentlyViewed && styles.toggleOptionActive,
              ]}
              onPress={() => {
                if (!showRecentlyViewed) {
                  setShowRecentlyViewed(true);
                  // Clear other filters
                  setFilterUserId(null);
                  setFilterUsername('');
                  setFilterCategoryId(null);
                  setFilterCategoryName('');
                  setShowSavedBlips(false);
                  setActiveFilter('Public');
                  setSelectedFilter('public');
                }
              }}
              activeOpacity={0.7}
              disabled={!isToggleActive}
            >
              {showRecentlyViewed && (
                <LinearGradient
                  colors={['#FF6B9D', '#FFA06B']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.toggleActiveBackground}
                />
              )}
              <MaterialCommunityIcons
                name="history"
                size={16}
                color={showRecentlyViewed ? '#fff' : (isUIDarkMode ? '#666' : '#999')}
                style={{ zIndex: 1 }}
              />
              <Text style={[
                styles.toggleText,
                { color: showRecentlyViewed ? '#fff' : (isUIDarkMode ? '#666' : '#999') },
                { zIndex: 1 }
              ]}>
                Recently Viewed
              </Text>
              <View style={[
                styles.graceBadge,
                {
                  backgroundColor: showRecentlyViewed ? 'rgba(255, 255, 255, 0.25)' : (isUIDarkMode ? 'rgba(255, 107, 157, 0.15)' : 'rgba(255, 107, 157, 0.1)'),
                  zIndex: 1
                }
              ]}>
                <Text style={[
                  styles.graceBadgeText,
                  { color: showRecentlyViewed ? '#fff' : '#FF6B9D' }
                ]}>
                  6d
                </Text>
              </View>
            </TouchableOpacity>
        </Animated.View>
      </TouchableOpacity>

      {/* Saved Blips Filter Indicator */}
      {showSavedBlips && (
        <View style={styles.categoryFilterIndicator}>
          <View style={styles.categoryFilterContent}>
            <Text style={{ fontSize: 18 }}>🔖</Text>
            <Text style={styles.categoryFilterText}>
              <Text style={styles.categoryFilterName}>Saved Blips</Text>
            </Text>
          </View>
          <TouchableOpacity
            style={styles.categoryFilterClose}
            onPress={() => {
              setShowSavedBlips(false);
              setSavedBlipIds(new Set());
              setFilterUserId(null);
              setFilterUsername('');
              setActiveFilter('Public');
              setSelectedFilter('public');
            }}
          >
            <MaterialCommunityIcons name="close" size={20} color="#666" />
          </TouchableOpacity>
        </View>
      )}

      {/* Category Filter Indicator */}
      {!showSavedBlips && filterCategoryId && filterCategoryName && (
        <View style={styles.categoryFilterIndicator}>
          <View style={styles.categoryFilterContent}>
            <MaterialCommunityIcons name="folder-outline" size={18} color="#FF6B9D" />
            <Text style={styles.categoryFilterText}>
              Category: <Text style={styles.categoryFilterName}>{filterCategoryName}</Text>
            </Text>
          </View>
          <TouchableOpacity
            style={styles.categoryFilterClose}
            onPress={() => {
              setFilterCategoryId(null);
              setFilterCategoryName('');
              setActiveFilter('Public');
              setSelectedFilter('public');

              // Manually refetch blips to ensure view refreshes after closing category filter
              if (location) {
                fetchNearbyBlips(location.latitude, location.longitude);
              }
            }}
          >
            <MaterialCommunityIcons name="close" size={20} color="#666" />
          </TouchableOpacity>
        </View>
      )}

      {/* New Figma UI: BottomNav */}
      <BottomNav
        currentTab={currentNavTab}
        onTabChange={(tab) => {
          setCurrentNavTab(tab);

          // Handle navigation based on tab
          if (tab === 'home') {
            handleHomePress();
          } else if (tab === 'explore') {
            // Navigate to explorer page
            router.push('/tabs/explorer');
          } else if (tab === 'people') {
            // Navigate to people search page
            router.push('/people');
          } else if (tab === 'profile') {
            // Navigate to user profile
            if (user) {
              router.push({
                pathname: '/profile/[userId]',
                params: { userId: user.id }
              });
            } else {
              Alert.alert('Not Logged In', 'Please sign in to view your profile.');
            }
          }
        }}
        onCameraPress={handleDropBlip}
        userAvatarUrl={userAvatar}
        username={username}
      />

      {/* Loading Overlay - Disabled to prevent blocking UI while driving */}
      {/* {isLoadingBlips && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={styles.loadingOverlayText}>Loading blips...</Text>
        </View>
      )} */}

      {/* Error State - Shows when blips failed to load but retryable */}
      {blipsError && !isLoadingBlips && blips.length === 0 && (
        <View style={styles.errorOverlay}>
          <EmptyState
            icon="⚠️"
            title="Failed to Load Blips"
            description={blipsError}
            actionLabel="Retry"
            onActionPress={() => location && fetchNearbyBlips(location.latitude, location.longitude)}
          />
        </View>
      )}

      {/* Cluster Selection Modal */}
      <Modal
        visible={selectedCluster !== null}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setSelectedCluster(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderContent}>
                <View style={styles.locationIconContainer}>
                  <MaterialCommunityIcons name="map-marker" size={24} color="#FF6B9D" />
                </View>
                <View style={styles.modalTitleContainer}>
                  <Text style={styles.modalTitle}>Blips at this location</Text>
                  <Text style={styles.modalLocationText} numberOfLines={2}>
                    {clusterLocation || 'Loading location...'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setSelectedCluster(null)}
                style={styles.modalCloseButton}
              >
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Sort Filter */}
            <View style={styles.modalFilterContainer}>
              <Text style={styles.modalFilterLabel}>Sort by:</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.modalFilterScroll}>
                {(['likes', 'newest', 'oldest', 'views'] as const).map((sort) => (
                  <TouchableOpacity
                    key={sort}
                    style={[
                      styles.modalFilterButton,
                      clusterSortBy === sort && styles.modalFilterButtonActive
                    ]}
                    onPress={() => setClusterSortBy(sort)}
                  >
                    <Text style={[
                      styles.modalFilterButtonText,
                      clusterSortBy === sort && styles.modalFilterButtonTextActive
                    ]}>
                      {sort === 'likes' ? 'Most Liked' : sort === 'newest' ? 'Newest' : sort === 'oldest' ? 'Oldest' : 'Most Viewed'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            <FlatList
              data={(() => {
                if (!selectedCluster) return [];
                const sorted = [...selectedCluster];
                if (clusterSortBy === 'newest') {
                  return sorted.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
                } else if (clusterSortBy === 'oldest') {
                  return sorted.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
                } else if (clusterSortBy === 'views') {
                  return sorted.sort((a, b) => b.views_count - a.views_count);
                } else {
                  // Most liked - sort by like counts
                  return sorted.sort((a, b) =>
                    (clusterLikeCounts[b.id] || 0) - (clusterLikeCounts[a.id] || 0)
                  );
                }
              })()}
              keyExtractor={(item) => item.id}
              removeClippedSubviews={true}
              maxToRenderPerBatch={8}
              windowSize={5}
              initialNumToRender={10}
              renderItem={({ item }) => (
                <ClusterBlipItem
                  blip={item}
                  onPress={() => {
                    setSelectedCluster(null);
                    handleBlipPress(item);
                  }}
                  likeCount={clusterLikeCounts[item.id] || 0}
                />
              )}
            />
          </View>
        </View>
      </Modal>

      {/* DEBUG PANEL - Shows what config is actually loaded */}
      {showDebug && (
        <View style={{
          position: 'absolute',
          top: 100,
          left: 20,
          right: 20,
          backgroundColor: 'rgba(0,0,0,0.9)',
          padding: 16,
          borderRadius: 12,
        }}>
          <TouchableOpacity
            onPress={() => setShowDebug(false)}
            style={{position: 'absolute', top: 8, right: 8, padding: 4}}
          >
            <Text style={{color: '#fff', fontSize: 18}}>✕</Text>
          </TouchableOpacity>
          <Text style={{color: '#fff', fontWeight: 'bold', marginBottom: 12, fontSize: 16}}>
            DEBUG - Build {debugConfig.buildNumber}
          </Text>
          <Text style={{color: '#fff', fontSize: 12, fontFamily: 'monospace'}}>
            Supabase URL:{'\n'}{debugConfig.supabaseUrl}...
          </Text>
          <Text style={{color: '#fff', fontSize: 12, fontFamily: 'monospace', marginTop: 8}}>
            Supabase Key:{'\n'}{debugConfig.supabaseKey}...
          </Text>
          <Text style={{color: '#fff', fontSize: 12, fontFamily: 'monospace', marginTop: 8}}>
            Maps Key:{'\n'}{debugConfig.mapsKey}...
          </Text>
        </View>
      )}

      {/* Real-time notification banner */}
      {notification && notification.type !== 'message' && notification.type !== 'comment' && (
        <NotificationBanner
          message={notification.message}
          type={notification.type}
          blipId={notification.blipId}
          userId={notification.userId}
          onDismiss={clearNotification}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  map: {
    width: '100%',
    height: '100%',
  },
  // Top Bar
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 12,
    backgroundColor: '#fff',
    gap: 8,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  locationIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#333',
  },
  iconButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#FF6B9D',
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  notificationBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  iconText: {
    fontSize: 16,
  },
  icon: {
    fontSize: 20,
  },
  // Search Results
  searchResultsContainer: {
    position: 'absolute',
    top: 100,
    left: 16,
    right: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    maxHeight: 300,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 10,
    zIndex: 101,
  },
  searchResultsList: {
    maxHeight: 300,
  },
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    gap: 12,
  },
  searchResultText: {
    flex: 1,
    fontSize: 14,
    color: '#333',
  },
  // Filter Tabs
  filterContainer: {
    position: 'absolute',
    top: 110,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    paddingVertical: 12,
  },
  filterTabs: {
    paddingHorizontal: 16,
    gap: 12,
  },
  filterTab: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
  },
  activeFilterTab: {
    backgroundColor: '#5B7FFF', // Default, will be overridden dynamically
  },
  filterTabText: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  activeFilterTabText: {
    color: '#fff',
  },
  // Cluster Markers
  clusterContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterPinContainer: {
    alignItems: 'center',
    position: 'relative',
  },
  clusterStackCircle3: {
    position: 'absolute',
    backgroundColor: '#4A6FE8',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  clusterStackCircle2: {
    position: 'absolute',
    backgroundColor: '#5B7FFF',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
  },
  clusterCircle: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    overflow: 'hidden',
  },
  clusterGradientBottom: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#5B7FFF', // Blue base
  },
  clusterGradientTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#7B68EE', // Purple tint
    opacity: 0.6,
  },
  clusterShine: {
    position: 'absolute',
    top: 5,
    left: 5,
    right: 5,
    height: '35%',
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    borderTopLeftRadius: 50,
    borderTopRightRadius: 50,
  },
  clusterPinPoint: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 13,
    borderRightWidth: 13,
    borderTopWidth: 20,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#5B7FFF',
    marginTop: -3,
  },
  clusterText: {
    color: '#fff',
    fontWeight: '900',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  // Glass Bubble Cluster Markers
  glassClusterContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassBubble: {
    backgroundColor: 'rgba(150, 190, 255, 0.35)', // Light blue with transparency
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.6)',
    shadowColor: '#5B7FFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  glassBubbleInner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.25)', // White glass tint
  },
  glassBubbleShine: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    height: '40%',
    backgroundColor: 'rgba(255, 255, 255, 0.5)', // Glossy shine effect
    borderTopLeftRadius: 100,
    borderTopRightRadius: 100,
  },
  avatarsContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  miniAvatar: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.8)',
    overflow: 'hidden',
  },
  miniAvatarImage: {
    width: '100%',
    height: '100%',
  },
  miniAvatarPlaceholder: {
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  miniAvatarText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  avatarBlurOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.25)', // Semi-transparent white for blur effect
  },
  countBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#FF6B9D',
    borderRadius: 12,
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  countBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '900',
  },
  glassPinPoint: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderTopWidth: 16,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: 'rgba(150, 190, 255, 0.8)',
    marginTop: -2,
  },
  // Avatar Markers
  avatarMarker: {
    position: 'relative',
    alignItems: 'center',
  },
  viewedMarker: {
    opacity: 0.4,
  },
  pinContainer: {
    alignItems: 'center',
  },
  avatarGradientBorder: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  pinPoint: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 12,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FF69B4',
    marginTop: -3,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 24,
    color: '#FF69B4',
    fontWeight: 'bold',
  },
  heartBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: '#fff',
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FF69B4',
  },
  heartIcon: {
    fontSize: 12,
  },
  lockBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: '#fff',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#9B59B6',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  viewBadge: {
    position: 'absolute',
    bottom: -8,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#fff',
  },
  viewText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  // Bottom Navigation
  bottomNavContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#000',
    paddingBottom: 24,
    paddingTop: 20,
    paddingHorizontal: 10,
  },
  bottomNav: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    marginHorizontal: 8,
  },
  navSpacer: {
    width: 80,
  },
  navIcon: {
    fontSize: 24,
  },
  navText: {
    color: '#fff',
    fontSize: 12,
  },
  profileAvatarContainer: {
    width: 28,
    height: 28,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#fff',
  },
  profileAvatar: {
    width: '100%',
    height: '100%',
  },
  profileAvatarPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#666',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileAvatarText: {
    fontSize: 14,
  },
  // Floating Drop Button
  floatingDropButton: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  floatingDropButtonLarge: {
    width: 120,
    height: 120,
    borderRadius: 60,
    bottom: 30,
    borderWidth: 3,
  },
  dropIcon: {
    width: 50,
    height: 50,
  },
  dropIconLarge: {
    width: 80,
    height: 80,
  },
  // Floating Schedule Button (appears above drop button when zoomed)
  floatingScheduleButton: {
    position: 'absolute',
    bottom: 170,
    alignSelf: 'center',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 215, 0, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#000',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  loadingText: {
    color: '#333',
    fontSize: 18,
    marginTop: 20,
    textAlign: 'center',
  },
  errorIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  errorText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  errorSubtext: {
    color: '#999',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 30,
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 25,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  // Loading & Error Overlays
  loadingOverlay: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -75 }, { translateY: -50 }],
    width: 150,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingOverlayText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  errorOverlay: {
    position: 'absolute',
    top: '30%',
    left: 20,
    right: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  emptyOverlay: {
    position: 'absolute',
    top: '25%',
    left: 20,
    right: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  // Cluster Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '70%',
    paddingBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  modalHeaderContent: {
    flexDirection: 'row',
    flex: 1,
    gap: 12,
  },
  locationIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFF0F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitleContainer: {
    flex: 1,
    gap: 4,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
  },
  modalLocationText: {
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
  },
  modalCloseButton: {
    padding: 4,
  },
  modalClose: {
    fontSize: 28,
    color: '#999',
    fontWeight: '300',
  },
  clusterBlipItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
    backgroundColor: '#fff',
  },
  clusterBlipAvatarContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#FF6B9D',
    marginRight: 16,
  },
  clusterBlipAvatarImage: {
    width: '100%',
    height: '100%',
  },
  clusterBlipAvatarPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FFF0F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  clusterBlipAvatarText: {
    fontSize: 24,
    color: '#FF6B9D',
    fontWeight: 'bold',
  },
  clusterBlipInfo: {
    flex: 1,
    gap: 4,
  },
  clusterBlipUsername: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  clusterBlipMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clusterBlipDistance: {
    fontSize: 13,
    color: '#666',
  },
  clusterBlipDot: {
    fontSize: 13,
    color: '#999',
  },
  clusterBlipViews: {
    fontSize: 13,
    color: '#666',
  },
  clusterBlipLikes: {
    fontSize: 13,
    color: '#666',
  },
  clusterBlipComments: {
    fontSize: 13,
    color: '#666',
  },
  modalFilterContainer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  modalFilterLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
    marginBottom: 8,
  },
  modalFilterScroll: {
    flexDirection: 'row',
  },
  modalFilterButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
    marginRight: 8,
  },
  modalFilterButtonActive: {
    backgroundColor: '#5B7FFF',
  },
  modalFilterButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
  },
  modalFilterButtonTextActive: {
    color: '#fff',
  },
  // User Location Marker (custom blue dot for dev mode)
  userLocationMarker: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  userLocationDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#4285F4',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  userLocationRing: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(66, 133, 244, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(66, 133, 244, 0.5)',
  },
  // Category Filter Indicator
  categoryFilterIndicator: {
    position: 'absolute',
    top: 170,
    left: 16,
    right: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    zIndex: 98,
  },
  categoryFilterContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  categoryFilterText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  categoryFilterName: {
    color: '#FF6B9D',
    fontWeight: '700',
  },
  categoryFilterClose: {
    padding: 4,
    marginLeft: 8,
  },
  // Map Style Indicator
  mapStyleIndicator: {
    position: 'absolute',
    top: 180,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 150,
  },
  mapStyleIndicatorContent: {
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 30,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  mapStyleIndicatorText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  // Blip Mode Toggle (New vs Recently Viewed)
  blipModeToggle: {
    position: 'absolute',
    top: 175,
    left: 16,
    right: 16,
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
    zIndex: 96,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
  },
  toggleOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 6,
    position: 'relative',
    overflow: 'hidden',
  },
  toggleOptionActive: {
    // Active state is handled by gradient
  },
  toggleActiveBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 10,
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  graceBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 2,
  },
  graceBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
