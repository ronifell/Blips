import * as Location from 'expo-location';
import { logger } from './logger';

/**
 * Calculate distance between two coordinates using Haversine formula
 * Returns distance in meters
 */
export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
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
}

/**
 * Check if user is at a specific location
 * @param targetLat Target latitude
 * @param targetLon Target longitude
 * @param radiusMeters Acceptable radius in meters (default: 100m)
 * @returns true if user is within radius
 */
export async function isUserAtLocation(
  targetLat: number,
  targetLon: number,
  radiusMeters: number = 100
): Promise<boolean> {
  try {
    // Check location permissions
    const { status } = await Location.getForegroundPermissionsAsync();

    if (status !== 'granted') {
      logger.warn('Location permission not granted');
      return false;
    }

    // Get current location
    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });

    const distance = calculateDistance(
      location.coords.latitude,
      location.coords.longitude,
      targetLat,
      targetLon
    );

    logger.log(`📍 Distance to target: ${Math.round(distance)}m (limit: ${radiusMeters}m)`);

    return distance <= radiusMeters;
  } catch (error) {
    logger.error('Error checking user location:', error);
    return false;
  }
}

/**
 * Get user's current location
 */
export async function getCurrentLocation(): Promise<{
  latitude: number;
  longitude: number;
} | null> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();

    if (status !== 'granted') {
      logger.warn('Location permission not granted');
      return null;
    }

    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });

    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
    };
  } catch (error) {
    logger.error('Error getting current location:', error);
    return null;
  }
}

/**
 * Format distance for display
 */
export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)}m`;
  }
  return `${(meters / 1000).toFixed(1)}km`;
}
