import React from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  colors,
  spacing,
  typography,
  borderRadius,
  shadows,
  touchTarget,
} from '@/lib/constants/theme';

type ButtonVariant = 'primary' | 'secondary' | 'outline';
type HapticFeedbackType = 'light' | 'medium' | 'heavy';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  hapticFeedback?: boolean;
  hapticType?: HapticFeedbackType;
}

export const Button: React.FC<ButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
  textStyle,
  hapticFeedback = true,
  hapticType = 'medium',
}) => {
  const handlePress = async () => {
    if (disabled || loading) return;

    // Trigger haptic feedback on press with configurable intensity
    if (hapticFeedback) {
      try {
        const feedbackStyle = {
          light: Haptics.ImpactFeedbackStyle.Light,
          medium: Haptics.ImpactFeedbackStyle.Medium,
          heavy: Haptics.ImpactFeedbackStyle.Heavy,
        }[hapticType];

        await Haptics.impactAsync(feedbackStyle);
      } catch (error) {
        // Haptics may not be available on all devices, fail silently
      }
    }

    onPress();
  };

  const getButtonStyle = (): ViewStyle => {
    const baseStyle: ViewStyle = {
      ...styles.button,
      ...(fullWidth && styles.fullWidth),
    };

    // Apply variant-specific styles
    switch (variant) {
      case 'primary':
        return {
          ...baseStyle,
          ...styles.primaryButton,
          ...(disabled && styles.disabledButton),
        };
      case 'secondary':
        return {
          ...baseStyle,
          ...styles.secondaryButton,
          ...(disabled && styles.disabledSecondaryButton),
        };
      case 'outline':
        return {
          ...baseStyle,
          ...styles.outlineButton,
          ...(disabled && styles.disabledOutlineButton),
        };
      default:
        return baseStyle;
    }
  };

  const getTextStyle = (): TextStyle => {
    const baseStyle: TextStyle = styles.buttonText;

    switch (variant) {
      case 'primary':
        return {
          ...baseStyle,
          ...styles.primaryText,
          ...(disabled && styles.disabledText),
        };
      case 'secondary':
        return {
          ...baseStyle,
          ...styles.secondaryText,
          ...(disabled && styles.disabledText),
        };
      case 'outline':
        return {
          ...baseStyle,
          ...styles.outlineText,
          ...(disabled && styles.disabledOutlineText),
        };
      default:
        return baseStyle;
    }
  };

  const isInteractable = !disabled && !loading;

  return (
    <TouchableOpacity
      style={[getButtonStyle(), style]}
      onPress={handlePress}
      disabled={!isInteractable}
      activeOpacity={0.7}
      accessible={true}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{
        disabled: disabled || loading,
        busy: loading,
      }}
      accessibilityHint={disabled ? 'Button is disabled' : loading ? 'Button is loading' : 'Double tap to activate'}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === 'primary' ? colors.white : colors.primary}
          size="small"
        />
      ) : (
        <Text style={[getTextStyle(), textStyle]}>{label}</Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.lg,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  fullWidth: {
    width: '100%',
  },

  // Primary variant
  primaryButton: {
    backgroundColor: colors.primary,
    ...shadows.sm,
  },
  primaryText: {
    color: colors.white,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },

  // Secondary variant
  secondaryButton: {
    backgroundColor: colors.secondary,
    ...shadows.sm,
  },
  secondaryText: {
    color: colors.white,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },

  // Outline variant
  outlineButton: {
    backgroundColor: colors.transparent,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  outlineText: {
    color: colors.primary,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },

  // Disabled states
  disabledButton: {
    backgroundColor: colors.backgroundSecondary,
    ...shadows.none,
  },
  disabledSecondaryButton: {
    backgroundColor: colors.backgroundSecondary,
    ...shadows.none,
  },
  disabledOutlineButton: {
    backgroundColor: colors.transparent,
    borderColor: colors.border,
  },
  disabledText: {
    color: colors.textDisabled,
  },
  disabledOutlineText: {
    color: colors.textDisabled,
  },

  // Base text
  buttonText: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },
});
