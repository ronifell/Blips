import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
  ImageStyle,
  TextStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { colors, spacing, typography, borderRadius, shadows } from '@/lib/constants/theme';

interface AvatarProps {
  uri?: string;
  name?: string;
  size?: number;
  showEditButton?: boolean;
  onEditPress?: () => void;
  style?: ViewStyle;
}

export const Avatar: React.FC<AvatarProps> = ({
  uri,
  name,
  size = 80,
  showEditButton = false,
  onEditPress,
  style,
}) => {
  // Extract first letter from name for fallback
  const getInitial = () => {
    if (!name) return '?';
    return name.charAt(0).toUpperCase();
  };

  const containerStyle: ViewStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
  };

  const imageContainerStyle: ImageStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
  };

  const editButtonSize = size * 0.3;
  const editButtonStyle: ViewStyle = {
    width: editButtonSize,
    height: editButtonSize,
    borderRadius: editButtonSize / 2,
    position: 'absolute',
    bottom: 0,
    right: 0,
  };

  const initialFontSize = size * 0.4;

  return (
    <View style={[styles.container, containerStyle, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={[styles.image, imageContainerStyle]}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={200}
          placeholder={{ uri: undefined }}
          accessible={true}
          accessibilityLabel={name ? `${name}'s avatar` : 'User avatar'}
        />
      ) : (
        <View
          style={[styles.placeholder, containerStyle]}
          accessible={true}
          accessibilityLabel={name ? `${name}'s avatar placeholder` : 'User avatar placeholder'}
          accessibilityRole="image"
        >
          <Text
            style={[
              styles.initial,
              { fontSize: initialFontSize },
            ]}
          >
            {getInitial()}
          </Text>
        </View>
      )}

      {showEditButton && (
        <TouchableOpacity
          style={[styles.editButton, editButtonStyle]}
          onPress={onEditPress}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessible={true}
          accessibilityLabel="Edit avatar"
          accessibilityRole="button"
          accessibilityHint="Double tap to edit your profile picture"
        >
          <Text style={styles.editIcon}>✏️</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
  },
  image: {
    backgroundColor: colors.backgroundSecondary,
  },
  placeholder: {
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  initial: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
  },
  editButton: {
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.md,
    borderWidth: 2,
    borderColor: colors.white,
  },
  editIcon: {
    fontSize: 12,
  },
});
