import React, { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, Image, Alert } from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { incrementBlipViews, toggleLike, getBlipLikes } from '../../lib/services/blips';
import { supabase } from '../../lib/supabase';
import * as Location from 'expo-location';

export default function BlipViewer() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const videoRef = useRef<Video>(null);

  const blipId = params.blipId as string;
  const videoUrl = params.videoUrl as string;
  const distance = params.distance as string;
  const userId = params.userId as string;
  const username = params.username as string;
  const blipLatitude = parseFloat(params.blipLatitude as string);
  const blipLongitude = parseFloat(params.blipLongitude as string);

  const [likeCount, setLikeCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [viewCount, setViewCount] = useState(0);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [canView, setCanView] = useState(true);
  const [distanceInFeet, setDistanceInFeet] = useState<number>(0);
  const [hasViewedBlip, setHasViewedBlip] = useState(false);

  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;

    const checkDistanceAndLoad = async () => {
      try {
        // Get initial location
        const currentLocation = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });

        // Calculate initial distance using Haversine formula
        const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
          const R = 6371e3; // Earth's radius in meters
          const φ1 = (lat1 * Math.PI) / 180;
          const φ2 = (lat2 * Math.PI) / 180;
          const Δφ = ((lat2 - lat1) * Math.PI) / 180;
          const Δλ = ((lon2 - lon1) * Math.PI) / 180;

          const a =
            Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
          const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          return R * c; // Distance in meters
        };

        const distanceMeters = calculateDistance(
          currentLocation.coords.latitude,
          currentLocation.coords.longitude,
          blipLatitude,
          blipLongitude
        );

        const feet = Math.round(distanceMeters * 3.28084);
        setDistanceInFeet(feet);

        // Check if user is within 100 feet to allow viewing
        if (feet > 100) {
          setCanView(false);
          Alert.alert(
            'Too Far Away',
            `You must be within 100ft of this blip to watch it. You are currently ${feet}ft away.`,
            [
              {
                text: 'OK',
                onPress: () => router.back()
              }
            ]
          );
          return;
        }

        // Increment view count when blip is viewed (only once)
        if (blipId && !hasViewedBlip) {
          incrementBlipViews(blipId);
          loadLikeData();
          setHasViewedBlip(true);
        }

        // Load user avatar
        if (userId) {
          loadUserAvatar();
        }

        // Start watching location for continuous updates
        locationSubscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 1000, // Update every second
            distanceInterval: 5, // Or when user moves 5 meters
          },
          (newPosition) => {
            const updatedDistanceMeters = calculateDistance(
              newPosition.coords.latitude,
              newPosition.coords.longitude,
              blipLatitude,
              blipLongitude
            );

            const updatedFeet = Math.round(updatedDistanceMeters * 3.28084);
            setDistanceInFeet(updatedFeet);

            // Check if user moved too far away
            if (updatedFeet > 100) {
              setCanView(false);
              Alert.alert(
                'Too Far Away',
                `You moved too far from this blip. You are currently ${updatedFeet}ft away.`,
                [
                  {
                    text: 'OK',
                    onPress: () => router.back()
                  }
                ]
              );
            }
          }
        );
      } catch (error) {
        console.error('Error checking distance:', error);
      }
    };

    checkDistanceAndLoad();

    // Cleanup: pause video and stop location tracking
    return () => {
      if (videoRef.current) {
        videoRef.current.pauseAsync().catch(() => {
          // Ignore errors if video isn't ready
        });
      }
      if (locationSubscription) {
        locationSubscription.remove();
      }
    };
  }, [blipId, userId, blipLatitude, blipLongitude]);

  // Pause video when screen loses focus (e.g., navigating to profile)
  useFocusEffect(
    React.useCallback(() => {
      return () => {
        // Pause when screen loses focus
        if (videoRef.current) {
          videoRef.current.pauseAsync().catch(() => {
            // Ignore errors if video isn't ready
          });
        }
      };
    }, [])
  );

  const loadLikeData = async () => {
    const { count, isLiked: liked } = await getBlipLikes(blipId);
    setLikeCount(count);
    setIsLiked(liked);
  };

  const loadUserAvatar = async () => {
    const { data } = await supabase
      .from('users')
      .select('avatar_url')
      .eq('id', userId)
      .single();

    if (data?.avatar_url) {
      setUserAvatar(data.avatar_url);
    }
  };

  const handleLike = async () => {
    // Store previous state for rollback
    const previousIsLiked = isLiked;
    const previousLikeCount = likeCount;

    // Optimistic update: Update UI immediately
    const optimisticIsLiked = !isLiked;
    setIsLiked(optimisticIsLiked);
    setLikeCount(prev => optimisticIsLiked ? prev + 1 : prev - 1);

    try {
      // Call API in background
      const newIsLiked = await toggleLike(blipId);

      // Verify the API result matches our optimistic update
      // If not, correct the state
      if (newIsLiked !== optimisticIsLiked) {
        setIsLiked(newIsLiked);
        setLikeCount(prev => newIsLiked ? prev + 1 : prev - 1);
      }
    } catch (error) {
      console.error('Error toggling like:', error);

      // Rollback on failure
      setIsLiked(previousIsLiked);
      setLikeCount(previousLikeCount);

      // Show error alert to user
      Alert.alert(
        'Failed to Update Like',
        'There was a problem updating your like. Please try again.',
        [{ text: 'OK' }]
      );
    }
  };

  return (
    <View style={styles.container}>
      {canView && (
        <Video
          ref={videoRef}
          source={{ uri: videoUrl }}
          style={styles.video}
          useNativeControls
          resizeMode={ResizeMode.CONTAIN}
          shouldPlay
          isLooping
        />
      )}

      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.closeButton}
          onPress={() => router.back()}
        >
          <Text style={styles.closeButtonText}>✕</Text>
        </TouchableOpacity>

        {/* User info - bottom left */}
        {username && userId && (
          <TouchableOpacity
            style={styles.userInfo}
            onPress={() => router.push({
              pathname: '/profile/[userId]',
              params: { userId }
            })}
          >
            <View style={styles.userAvatar}>
              {userAvatar ? (
                <Image source={{ uri: userAvatar }} style={styles.userAvatarImage} />
              ) : (
                <Text style={styles.userAvatarText}>
                  {username.charAt(0).toUpperCase()}
                </Text>
              )}
            </View>
            <Text style={styles.username}>@{username}</Text>
          </TouchableOpacity>
        )}

        {/* Right side actions */}
        <View style={styles.rightActions}>
          {/* Like button */}
          <TouchableOpacity style={styles.actionButton} onPress={handleLike}>
            <Text style={styles.actionIcon}>{isLiked ? '❤️' : '🤍'}</Text>
            <Text style={styles.actionCount}>{likeCount}</Text>
          </TouchableOpacity>

          {/* View count */}
          <View style={styles.actionButton}>
            <Text style={styles.actionIcon}>👁️</Text>
            <Text style={styles.actionCount}>{params.viewCount || 0}</Text>
          </View>
        </View>

        {distanceInFeet > 0 && (
          <View style={styles.distanceIndicator}>
            <Text style={styles.distanceText}>
              {distanceInFeet >= 5280
                ? `${(distanceInFeet / 5280).toFixed(1)}mi away`
                : `${distanceInFeet}ft away`}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  video: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'box-none',
  },
  closeButton: {
    position: 'absolute',
    top: 60,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  userInfo: {
    position: 'absolute',
    left: 20,
    bottom: 120,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    pointerEvents: 'auto',
  },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    overflow: 'hidden',
  },
  userAvatarImage: {
    width: '100%',
    height: '100%',
  },
  userAvatarText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  username: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  rightActions: {
    position: 'absolute',
    right: 20,
    bottom: 120,
    gap: 20,
    pointerEvents: 'auto',
  },
  actionButton: {
    alignItems: 'center',
    gap: 4,
  },
  actionIcon: {
    fontSize: 32,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  actionCount: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  distanceIndicator: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  distanceText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
});
