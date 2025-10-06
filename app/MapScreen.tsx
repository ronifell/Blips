import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, Alert, ActivityIndicator, TextInput, ScrollView, Image, Dimensions, Keyboard, FlatList, Modal } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { getNearbyBlips } from '../lib/services/blips';
import { BlipWithDistance } from '../lib/types/database';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/contexts/AuthContext';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';

// Helper to get environment variables (works in both dev and production)
const getGoogleMapsApiKey = (): string => {
  const extraConfig = Constants.expoConfig?.extra;
  return extraConfig?.googleMapsApiKey || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
};

// Cluster marker component with React.memo
const ClusterMarker = React.memo(({ count }: { count: number }) => {
  return (
    <View style={styles.clusterContainer}>
      <View style={styles.clusterPinContainer}>
        <View style={styles.clusterCircle}>
          <Text style={styles.clusterText}>{count}</Text>
        </View>
        <View style={styles.clusterPinPoint} />
      </View>
    </View>
  );
}, (prevProps, nextProps) => prevProps.count === nextProps.count);

// BlipMarker component to show user avatar with React.memo
const BlipMarker = React.memo(({ blipId, userId, hasViewed, isScheduled }: { blipId: string; userId: string; hasViewed?: boolean; isScheduled?: boolean }) => {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadUserData();
  }, [userId]);

  const loadUserData = async () => {
    try {
      const { data } = await supabase
        .from('users')
        .select('avatar_url, username')
        .eq('id', userId)
        .single();

      if (data) {
        setAvatarUrl(data.avatar_url);
        setUsername(data.username || '');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={[styles.avatarMarker, hasViewed && styles.viewedMarker]}>
      <View style={styles.pinContainer}>
        <View style={[styles.avatarCircle, isScheduled && styles.scheduledAvatarCircle]}>
          {isLoading ? (
            <ActivityIndicator size="small" color="#FF6B9D" />
          ) : avatarUrl ? (
            <Image
              source={{ uri: avatarUrl, cache: 'reload' }}
              style={styles.avatarImage}
            />
          ) : (
            <Text style={styles.avatarText}>
              {username ? username.charAt(0).toUpperCase() : '👤'}
            </Text>
          )}
        </View>
        <View style={[styles.pinPoint, isScheduled && styles.scheduledPinPoint]} />
      </View>
    </View>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.blipId === nextProps.blipId &&
    prevProps.userId === nextProps.userId &&
    prevProps.hasViewed === nextProps.hasViewed &&
    prevProps.isScheduled === nextProps.isScheduled
  );
});

// ClusterBlipItem component for modal list
function ClusterBlipItem({ blip, onPress }: { blip: BlipWithDistance; onPress: () => void }) {
  const [userData, setUserData] = useState<{ username: string; avatar_url: string | null } | null>(null);

  useEffect(() => {
    loadUserData();
  }, [blip.user_id]);

  const loadUserData = async () => {
    try {
      const { data } = await supabase
        .from('users')
        .select('username, avatar_url')
        .eq('id', blip.user_id)
        .single();

      if (data) {
        setUserData(data);
      }
    } catch (error) {
      console.error('Error loading user data:', error);
    }
  };

  return (
    <TouchableOpacity style={styles.clusterBlipItem} onPress={onPress}>
      <View style={styles.clusterBlipAvatarContainer}>
        {userData?.avatar_url ? (
          <Image
            source={{ uri: userData.avatar_url, cache: 'reload' }}
            style={styles.clusterBlipAvatarImage}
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
        <Text style={styles.clusterBlipUsername}>@{userData?.username || 'Loading...'}</Text>
        <View style={styles.clusterBlipMeta}>
          <Text style={styles.clusterBlipDistance}>
            {(() => {
              const feet = Math.round(blip.distance_meters * 3.28084);
              if (feet >= 5280) {
                const miles = (feet / 5280).toFixed(1);
                return `${miles}mi away`;
              }
              return `${feet}ft away`;
            })()}
          </Text>
          <Text style={styles.clusterBlipDot}> • </Text>
          <Text style={styles.clusterBlipViews}>{blip.views_count} views</Text>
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

type FilterTab = 'Public' | 'Followers' | 'Friends' | 'My Blips' | 'Filter';

export default function MapScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user } = useAuth();
  const mapRef = useRef<MapView>(null);
  const [location, setLocation] = useState<LocationCoords | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blips, setBlips] = useState<BlipWithDistance[]>([]);
  const [isLoadingBlips, setIsLoadingBlips] = useState(false);
  const [blipsError, setBlipsError] = useState<string | null>(null);
  const [selectedBlip, setSelectedBlip] = useState<BlipWithDistance | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterTab>('Public');
  const [isZoomedIn, setIsZoomedIn] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDebug, setShowDebug] = useState(true);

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
  const [filterUserId, setFilterUserId] = useState<string | null>(params.filterUserId as string || null);
  const [filterUsername, setFilterUsername] = useState<string>(params.filterUsername as string || '');

  // Log auth state on mount
  useEffect(() => {
    console.log('🔐 [MapScreen] Component mounted. User:', user?.id || 'null');
    console.log('🔐 [MapScreen] User object:', JSON.stringify(user, null, 2));
  }, []);

  // Log when user changes
  useEffect(() => {
    console.log('🔐 [MapScreen] User changed:', user?.id || 'null');
  }, [user]);

  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;

    (async () => {
      try {
        // Request location permission
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setErrorMsg('Permission to access location was denied');
          Alert.alert('Permission Denied', 'Location permission is required to use Blipss');
          return;
        }

        // Get current location with higher accuracy
        let currentLocation = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });

        console.log('Current location:', currentLocation.coords);

        const newLocation = {
          latitude: currentLocation.coords.latitude,
          longitude: currentLocation.coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };

        setLocation(newLocation);

        // Fetch nearby blips
        await fetchNearbyBlips(
          currentLocation.coords.latitude,
          currentLocation.coords.longitude
        );

        // Load user avatar
        if (user) {
          console.log('🔐 Loading avatar for user:', user.id);
          const { data, error } = await supabase
            .from('users')
            .select('avatar_url')
            .eq('id', user.id)
            .single();

          if (error) {
            console.error('❌ Error loading avatar:', error);
          }

          console.log('📸 Avatar URL from DB:', data?.avatar_url || 'null');

          if (data?.avatar_url) {
            setUserAvatar(data.avatar_url);
          } else {
            console.log('⚠️ No avatar_url found for user');
          }
        } else {
          console.log('❌ No authenticated user');
        }

        // Start watching location for continuous updates with optimized settings
        let lastDistanceCalcTime = 0;
        const DISTANCE_CALC_DEBOUNCE = 2000; // Debounce distance calculations to every 2 seconds

        locationSubscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 5000, // Update every 5 seconds instead of 1 second
            distanceInterval: 20, // Or when user moves 20 meters instead of 5
          },
          (newPosition) => {
            const updatedLocation = {
              latitude: newPosition.coords.latitude,
              longitude: newPosition.coords.longitude,
              latitudeDelta: 0.01,
              longitudeDelta: 0.01,
            };

            setLocation(updatedLocation);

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
      } catch (error) {
        console.error('Error getting location:', error);
        setErrorMsg('Failed to get current location');
      }
    })();

    // Cleanup location subscription on unmount
    return () => {
      if (locationSubscription) {
        locationSubscription.remove();
      }
    };
  }, []);

  // Refresh blips when screen comes into focus or filter changes
  useFocusEffect(
    React.useCallback(() => {
      if (location) {
        fetchNearbyBlips(location.latitude, location.longitude);
      }
      // Reset zoom state when returning to map
      setIsZoomedIn(false);
      // Load unread notifications count
      loadUnreadCount();
      // Reload user avatar
      loadUserAvatar();
    }, [location, activeFilter])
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

  // Subscribe to real-time blip changes (for scheduled blips becoming active)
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
          // Refresh blips when any blip is inserted, updated, or deleted
          console.log('🔄 Blip change detected, refreshing map...');
          fetchNearbyBlips(location.latitude, location.longitude);
        }
      )
      .subscribe();

    return () => {
      blipsChannel.unsubscribe();
    };
  }, [location, activeFilter]);

  // Removed polling interval - relying solely on real-time subscription for scheduled blips

  const loadUserAvatar = async () => {
    if (user) {
      console.log('🔐 [loadUserAvatar] Loading avatar for user:', user.id);
      const { data, error } = await supabase
        .from('users')
        .select('avatar_url')
        .eq('id', user.id)
        .single();

      if (error) {
        console.error('❌ [loadUserAvatar] Error loading avatar:', error);
      }

      console.log('📸 [loadUserAvatar] Avatar URL from DB:', data?.avatar_url || 'null');

      if (data?.avatar_url) {
        setUserAvatar(data.avatar_url);
      } else {
        console.log('⚠️ [loadUserAvatar] No avatar_url found for user');
      }
    } else {
      console.log('❌ [loadUserAvatar] No authenticated user');
    }
  };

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
      console.error('Error searching location:', error);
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
      console.error('Error selecting location:', error);
    }
  };

  const loadUnreadCount = async () => {
    if (!user) return;

    try {
      // Get last viewed timestamp
      let lastViewedAt = '1970-01-01T00:00:00Z';
      try {
        const { data: viewData } = await supabase
          .from('notification_views')
          .select('last_viewed_at')
          .eq('user_id', user.id)
          .maybeSingle();

        lastViewedAt = viewData?.last_viewed_at || '1970-01-01T00:00:00Z';
      } catch (error: any) {
        // Table might not exist yet, use default timestamp
        if (error?.code !== '42P01') {
          console.error('Error loading notification views:', error);
        }
      }

      // Get user's blip IDs for like notifications
      const { data: userBlips } = await supabase
        .from('blips')
        .select('id')
        .eq('user_id', user.id);

      const blipIds = userBlips?.map(b => b.id) || [];

      // Get likes count on user's blips (only new ones since last view)
      let likesCount = 0;
      if (blipIds.length > 0) {
        const { count } = await supabase
          .from('blip_likes')
          .select('*', { count: 'exact', head: true })
          .in('blip_id', blipIds)
          .neq('user_id', user.id)
          .gt('created_at', lastViewedAt);

        likesCount = count || 0;
      }

      // Get followers count (only new ones since last view)
      const { count: followersCount } = await supabase
        .from('followers')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', user.id)
        .gt('created_at', lastViewedAt);

      // Get friend requests count
      const { count: friendCount } = await supabase
        .from('friend_requests')
        .select('*', { count: 'exact', head: true })
        .eq('receiver_id', user.id)
        .eq('status', 'pending');

      // Get user's conversations to count unread messages
      const { data: participantData } = await supabase
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', user.id);

      let conversationsWithUnreadMessages = 0;
      if (participantData && participantData.length > 0) {
        const conversationIds = participantData.map(p => p.conversation_id);

        // Get distinct conversations with unread messages
        const { data: unreadConversations } = await supabase
          .from('messages')
          .select('conversation_id')
          .in('conversation_id', conversationIds)
          .eq('is_read', false)
          .neq('sender_id', user.id);

        // Count unique conversation IDs with unread messages
        const uniqueConversations = new Set(unreadConversations?.map(m => m.conversation_id) || []);
        conversationsWithUnreadMessages = uniqueConversations.size;
      }

      setUnreadCount(likesCount + (followersCount || 0) + (friendCount || 0));
      setUnreadMessagesCount(conversationsWithUnreadMessages);
    } catch (error) {
      console.error('Error loading unread count:', error);
    }
  };

  const fetchNearbyBlips = useCallback(async (lat: number, lng: number) => {
    setIsLoadingBlips(true);
    setBlipsError(null);

    // Add timeout to prevent infinite loading
    const timeoutId = setTimeout(() => {
      setBlipsError('Request timed out. Please check your connection and try again.');
      setIsLoadingBlips(false);
    }, 15000); // 15 second timeout

    try {
      // Skip DELETE query - it might be causing hangs
      // await supabase
      //   .from('blips')
      //   .delete()
      //   .lte('delete_at', new Date().toISOString());

      let nearbyBlips = await getNearbyBlips(lat, lng); // Get all blips
      clearTimeout(timeoutId); // Clear timeout if successful
      console.log('📍 Fetched blips from DB:', nearbyBlips.length);
      console.log('🔍 Active filter:', activeFilter);

      // CRITICAL FIX: Check if getNearbyBlips silently failed and returned empty array
      // If we got empty array but expected data, check for network/auth issues
      if (nearbyBlips.length === 0) {
        console.warn('⚠️ No blips returned - could be empty result or silent error');
      }

      // If filterUserId is set, show only that user's blips
      if (filterUserId) {
        nearbyBlips = nearbyBlips.filter(blip => blip.user_id === filterUserId);
        setActiveFilter('Filter' as FilterTab);
        console.log('🔍 After filterUserId:', nearbyBlips.length);
      }
      // Otherwise apply regular filters
      else if (activeFilter === 'My Blips' && user) {
        // Only show user's own blips
        nearbyBlips = nearbyBlips.filter(blip => blip.user_id === user.id);
        console.log('🔍 After My Blips filter:', nearbyBlips.length);
      } else if (activeFilter === 'Followers' && user) {
        // Only show blips from users the current user follows (excluding own blips)
        const { data: following } = await supabase
          .from('followers')
          .select('following_id')
          .eq('follower_id', user.id);

        const followingIds = following?.map(f => f.following_id) || [];
        console.log('🔍 Following IDs:', followingIds.length);
        nearbyBlips = nearbyBlips.filter(blip =>
          followingIds.includes(blip.user_id) && blip.user_id !== user.id
        );
        console.log('🔍 After Followers filter:', nearbyBlips.length);
      } else if (activeFilter === 'Friends' && user) {
        // Only show blips from accepted friends (excluding own blips)
        const { data: friendRequests } = await supabase
          .from('friend_requests')
          .select('sender_id, receiver_id')
          .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
          .eq('status', 'accepted');

        const friendIds = friendRequests?.map(req =>
          req.sender_id === user.id ? req.receiver_id : req.sender_id
        ) || [];
        console.log('🔍 Friend IDs:', friendIds.length);
        nearbyBlips = nearbyBlips.filter(blip =>
          friendIds.includes(blip.user_id) && blip.user_id !== user.id
        );
        console.log('🔍 After Friends filter:', nearbyBlips.length);
      } else if (activeFilter === 'Public') {
        // Show all blips (including user's own)
        // No filtering needed - show everything
        console.log('🔍 Public filter - showing all blips');
      }

      console.log('✅ Final blips to display:', nearbyBlips.length);
      setBlips(nearbyBlips);
      setBlipsError(null);
    } catch (error) {
      clearTimeout(timeoutId); // Clear timeout on error
      console.error('❌ Error fetching nearby blips:', error);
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
  }, [activeFilter, filterUserId, user]);

  // Simple clustering based on proximity
  const clusteredMarkers = useMemo(() => {
    console.log('🗺️ Creating markers for blips:', blips.length);
    if (!mapRegion) return { clusters: [], singles: blips };

    const CLUSTER_DISTANCE = 0.0002; // Adjust this to control clustering sensitivity
    const processed = new Set<string>();
    const clusters: Array<{ lat: number; lng: number; count: number; blips: BlipWithDistance[] }> = [];
    const singles: BlipWithDistance[] = [];

    blips.forEach((blip) => {
      if (processed.has(blip.id)) return;

      const nearby = blips.filter((other) => {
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

    console.log('🗺️ Clusters:', clusters.length, 'Singles:', singles.length);
    return { clusters, singles };
  }, [blips, mapRegion]);

  const handleDropBlip = async () => {
    if (!mapRef.current) return;

    // Heavy impact haptic feedback for drop blip action
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    if (!isZoomedIn) {
      // Get current location
      const currentLocation = await Location.getCurrentPositionAsync({});

      // Update location state
      const newLocation = {
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        latitudeDelta: 0.0005, // Very very close zoom
        longitudeDelta: 0.0005,
      };
      setLocation(newLocation);

      // Zoom in very close to user's exact location
      mapRef.current.animateToRegion(newLocation, 400);

      // Mark as zoomed in to enlarge button
      setTimeout(() => {
        setIsZoomedIn(true);
      }, 400);
    } else {
      // Already zoomed in, go to camera
      router.push('/blip/record');
    }
  };

  const handleHomePress = async () => {
    if (!mapRef.current) return;

    // Get current location
    const currentLocation = await Location.getCurrentPositionAsync({});
    const newLocation = {
      latitude: currentLocation.coords.latitude,
      longitude: currentLocation.coords.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    // Update location state
    setLocation(newLocation);

    // Zoom to current location
    mapRef.current.animateToRegion(newLocation, 400);

    // Reset button to normal size
    setIsZoomedIn(false);

    // Refresh blips at new location
    await fetchNearbyBlips(currentLocation.coords.latitude, currentLocation.coords.longitude);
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

    router.push({
      pathname: '/blip/viewer',
      params: {
        blipId: blip.id,
        videoUrl: blip.video_url,
        distance: blip.distance_meters.toString(),
        viewCount: blip.views_count.toString(),
        userId: userData?.id || '',
        username: userData?.username || '',
        blipLatitude: blip.latitude.toString(),
        blipLongitude: blip.longitude.toString(),
      },
    });
  };

  if (errorMsg) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{errorMsg}</Text>
      </View>
    );
  }

  if (!location) {
    return (
      <View style={styles.container}>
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
        initialRegion={location}
        showsUserLocation={true}
        showsMyLocationButton={false}
        onRegionChangeComplete={(region) => setMapRegion(region)}
        onPress={() => {
          Keyboard.dismiss();
          setShowSearchResults(false);
        }}
      >
        {/* Cluster markers */}
        {clusteredMarkers.clusters.map((cluster, index) => (
          <Marker
            key={`cluster-${index}`}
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
            <ClusterMarker count={cluster.count} />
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
            accessibilityLabel={`Blip marker${blip.has_viewed ? ', already viewed' : ''}${blip.is_scheduled ? ', scheduled' : ''}`}
            accessibilityHint="Tap to view this blip"
          >
            <BlipMarker blipId={blip.id} userId={blip.user_id} hasViewed={blip.has_viewed} isScheduled={blip.is_scheduled} />
          </Marker>
        ))}
      </MapView>

      {/* Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.searchBar}>
          <MaterialCommunityIcons name="map-marker" size={20} color="#FF6B9D" style={styles.locationIcon} />
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            placeholder="Search by City"
            placeholderTextColor="#999"
            value={searchQuery}
            onChangeText={handleSearch}
            onFocus={() => {
              // Select all text when focused
              searchInputRef.current?.setNativeProps({
                selection: { start: 0, end: searchQuery.length }
              });
              if (searchResults.length > 0) {
                setShowSearchResults(true);
              }
            }}
            selectTextOnFocus={true}
            accessibilityLabel="Search for a city or location"
            accessibilityHint="Type a location name to search and navigate the map"
          />
        </View>
        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => router.push('/chats')}
        >
          <View style={styles.iconCircle}>
            <Ionicons name="chatbubble-outline" size={20} color="#333" />
            {unreadMessagesCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => router.push('/(tabs)/notifications')}
        >
          <View style={styles.iconCircle}>
            <Ionicons name="notifications-outline" size={20} color="#333" />
            {unreadCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.iconButton}
          onPress={async () => {
            Alert.alert(
              'Log Out',
              'Are you sure you want to log out?',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Log Out',
                  style: 'destructive',
                  onPress: async () => {
                    await supabase.auth.signOut();
                    router.replace('/welcome');
                  }
                }
              ]
            );
          }}
        >
          <View style={styles.iconCircle}>
            <Ionicons name="log-out-outline" size={20} color="#333" />
          </View>
        </TouchableOpacity>
      </View>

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

      {/* Filter Tabs */}
      <View style={styles.filterContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterTabs}>
          {(['Public', 'Followers', 'Friends', 'My Blips', 'Filter'] as FilterTab[]).map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.filterTab, activeFilter === tab && styles.activeFilterTab]}
              onPress={async () => {
                // Selection haptic feedback for filter tab change
                await Haptics.selectionAsync();

                // Clear user filter when clicking regular filters
                if (tab !== 'Filter') {
                  setFilterUserId(null);
                  setFilterUsername('');
                }
                setActiveFilter(tab);

                // Refetch blips with the new filter
                if (location) {
                  await fetchNearbyBlips(location.latitude, location.longitude);
                }
              }}
              accessibilityLabel={`Filter by ${tab === 'Filter' && filterUsername ? filterUsername : tab}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeFilter === tab }}
              accessibilityHint={`Show ${tab === 'Filter' && filterUsername ? filterUsername + "'s" : tab} blips on the map`}
            >
              <Text style={[styles.filterTabText, activeFilter === tab && styles.activeFilterTabText]}>
                {tab === 'Filter' && filterUsername ? `@${filterUsername}` : tab}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Bottom Navigation with Cutout */}
      <View style={styles.bottomNavContainer}>
        <Svg
          height="138"
          width={Dimensions.get('window').width}
          style={styles.bottomNavSvg}
        >
          <Path
            d={`M 0 50
                Q ${Dimensions.get('window').width / 2 - 60} 50, ${Dimensions.get('window').width / 2 - 50} 40
                Q ${Dimensions.get('window').width / 2} 0, ${Dimensions.get('window').width / 2 + 50} 40
                Q ${Dimensions.get('window').width / 2 + 60} 50, ${Dimensions.get('window').width} 50
                L ${Dimensions.get('window').width} 200
                L 0 200
                Z`}
            fill="#000"
          />
        </Svg>
        <View style={styles.bottomNav}>
          <TouchableOpacity style={styles.navItem} onPress={handleHomePress}>
            <MaterialCommunityIcons name="home-search" size={24} color="#fff" />
            <Text style={styles.navText}>Home</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.navItem}>
            <MaterialCommunityIcons name="compass-outline" size={24} color="#fff" />
            <Text style={styles.navText}>Explore</Text>
          </TouchableOpacity>

          <View style={styles.navSpacer} />

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => router.push('/people')}
          >
            <MaterialCommunityIcons name="account-group-outline" size={24} color="#fff" />
            <Text style={styles.navText}>People</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => {
              if (user) {
                router.push({
                  pathname: '/profile/[userId]',
                  params: { userId: user.id }
                });
              } else {
                Alert.alert('Not Logged In', 'Please sign in to view your profile.');
              }
            }}
          >
            <View style={styles.profileAvatarContainer}>
              {userAvatar ? (
                <Image
                  key={userAvatar}
                  source={{ uri: userAvatar, cache: 'reload' }}
                  style={styles.profileAvatar}
                />
              ) : (
                <View style={styles.profileAvatarPlaceholder}>
                  <Text style={styles.profileAvatarText}>👤</Text>
                </View>
              )}
            </View>
            <Text style={styles.navText}>Profile</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Loading Overlay - Shows when blips are loading */}
      {isLoadingBlips && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={styles.loadingOverlayText}>Loading blips...</Text>
        </View>
      )}

      {/* Error State - Shows when blips failed to load but retryable */}
      {blipsError && !isLoadingBlips && blips.length === 0 && (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorOverlayText}>{blipsError}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => location && fetchNearbyBlips(location.latitude, location.longitude)}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Floating Drop Button */}
      <TouchableOpacity
        style={[
          styles.floatingDropButton,
          isZoomedIn && styles.floatingDropButtonLarge
        ]}
        onPress={handleDropBlip}
        accessibilityLabel={isZoomedIn ? "Record a blip" : "Drop a blip at your location"}
        accessibilityRole="button"
        accessibilityHint={isZoomedIn ? "Opens camera to record a video blip" : "Zooms to your location to drop a blip"}
      >
        <Image
          source={require('../assets/blip-icon.png')}
          style={[styles.dropIcon, isZoomedIn && styles.dropIconLarge]}
          resizeMode="contain"
        />
      </TouchableOpacity>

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
            <FlatList
              data={selectedCluster}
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
          zIndex: 9999,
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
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
    elevation: 5,
    zIndex: 1000,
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
    backgroundColor: '#5B7FFF',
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
  },
  clusterCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  clusterPinPoint: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderTopWidth: 15,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FF6B9D',
    marginTop: -3,
  },
  clusterText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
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
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FF69B4',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  scheduledAvatarCircle: {
    borderColor: '#FFD700',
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
  scheduledPinPoint: {
    borderTopColor: '#FFD700',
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
    height: 200,
  },
  bottomNavSvg: {
    position: 'absolute',
    bottom: 0,
  },
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    paddingBottom: 24,
    paddingTop: 20,
    paddingHorizontal: 10,
    justifyContent: 'space-around',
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
    elevation: 10,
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
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  loadingText: {
    color: '#fff',
    fontSize: 18,
  },
  errorText: {
    color: '#333',
    fontSize: 16,
    textAlign: 'center',
    paddingHorizontal: 20,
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
    top: '50%',
    left: 20,
    right: 20,
    transform: [{ translateY: -80 }],
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
  },
  errorIcon: {
    fontSize: 48,
  },
  errorOverlayText: {
    color: '#333',
    fontSize: 16,
    textAlign: 'center',
    fontWeight: '500',
  },
  retryButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 25,
    marginTop: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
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
    elevation: 10,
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
});
