import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import { Ionicons } from '@expo/vector-icons';
import { logger } from '@/lib/utils/logger';

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Password strength calculation
  const getPasswordStrength = (password: string): { strength: number; label: string; color: string } => {
    if (!password) return { strength: 0, label: '', color: '#666' };

    let strength = 0;

    // Length check
    if (password.length >= 8) strength += 25;
    if (password.length >= 12) strength += 15;

    // Contains lowercase
    if (/[a-z]/.test(password)) strength += 15;

    // Contains uppercase
    if (/[A-Z]/.test(password)) strength += 15;

    // Contains numbers
    if (/[0-9]/.test(password)) strength += 15;

    // Contains special characters
    if (/[^A-Za-z0-9]/.test(password)) strength += 15;

    let label = '';
    let color = '#666';

    if (strength < 30) {
      label = 'Weak';
      color = '#FF3B30';
    } else if (strength < 60) {
      label = 'Fair';
      color = '#FF9500';
    } else if (strength < 80) {
      label = 'Good';
      color = '#FFCC00';
    } else {
      label = 'Strong';
      color = '#34C759';
    }

    return { strength, label, color };
  };

  const passwordStrength = getPasswordStrength(newPassword);

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    if (newPassword.length < 8) {
      Alert.alert('Error', 'New password must be at least 8 characters long');
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert('Error', 'New passwords do not match');
      return;
    }

    if (newPassword === currentPassword) {
      Alert.alert('Error', 'New password must be different from current password');
      return;
    }

    setIsLoading(true);

    try {
      // Verify current password by attempting to sign in
      const currentEmail = user?.email;
      if (!currentEmail) {
        throw new Error('No current email found');
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: currentEmail,
        password: currentPassword,
      });

      if (signInError) {
        Alert.alert('Error', 'Current password is incorrect');
        setIsLoading(false);
        return;
      }

      // Update password
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      Alert.alert(
        'Password Updated',
        'Your password has been successfully changed.',
        [
          {
            text: 'OK',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (error: any) {
      logger.error('Error changing password:', error);
      Alert.alert('Error', error.message || 'Failed to change password');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#FFFFFF' : '#333'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Change Password</Text>
        <View style={styles.placeholder} />
      </View>

      <View style={styles.content}>
        <Text style={[styles.description, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
          Enter your current password and choose a new password. Make sure it's at least 8 characters long.
        </Text>

        {/* Current Password Input */}
        <View style={styles.inputContainer}>
          <Text style={[styles.label, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>Current Password</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <Ionicons name="lock-closed-outline" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            <TextInput
              style={[styles.input, { color: isDarkMode ? '#FFFFFF' : '#333' }]}
              placeholder="Enter current password"
              placeholderTextColor={isDarkMode ? '#666' : '#999'}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry={!showCurrentPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowCurrentPassword(!showCurrentPassword)} style={styles.eyeIcon}>
              <Ionicons
                name={showCurrentPassword ? 'eye-outline' : 'eye-off-outline'}
                size={20}
                color={isDarkMode ? '#A0A0A0' : '#999'}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* New Password Input */}
        <View style={styles.inputContainer}>
          <Text style={[styles.label, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>New Password</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <Ionicons name="lock-closed-outline" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            <TextInput
              style={[styles.input, { color: isDarkMode ? '#FFFFFF' : '#333' }]}
              placeholder="Enter new password"
              placeholderTextColor={isDarkMode ? '#666' : '#999'}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showNewPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowNewPassword(!showNewPassword)} style={styles.eyeIcon}>
              <Ionicons
                name={showNewPassword ? 'eye-outline' : 'eye-off-outline'}
                size={20}
                color={isDarkMode ? '#A0A0A0' : '#999'}
              />
            </TouchableOpacity>
          </View>

          {/* Password Strength Indicator */}
          {newPassword.length > 0 && (
            <View style={styles.strengthContainer}>
              <View style={styles.strengthBarContainer}>
                <View
                  style={[
                    styles.strengthBar,
                    {
                      width: `${passwordStrength.strength}%`,
                      backgroundColor: passwordStrength.color,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.strengthLabel, { color: passwordStrength.color }]}>
                {passwordStrength.label}
              </Text>
            </View>
          )}
        </View>

        {/* Confirm Password Input */}
        <View style={styles.inputContainer}>
          <Text style={[styles.label, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>Confirm New Password</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <Ionicons name="lock-closed-outline" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            <TextInput
              style={[styles.input, { color: isDarkMode ? '#FFFFFF' : '#333' }]}
              placeholder="Confirm new password"
              placeholderTextColor={isDarkMode ? '#666' : '#999'}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowConfirmPassword(!showConfirmPassword)} style={styles.eyeIcon}>
              <Ionicons
                name={showConfirmPassword ? 'eye-outline' : 'eye-off-outline'}
                size={20}
                color={isDarkMode ? '#A0A0A0' : '#999'}
              />
            </TouchableOpacity>
          </View>

          {/* Password Match Indicator */}
          {confirmPassword.length > 0 && (
            <View style={styles.matchContainer}>
              {newPassword === confirmPassword ? (
                <View style={styles.matchRow}>
                  <Ionicons name="checkmark-circle" size={16} color="#34C759" />
                  <Text style={[styles.matchText, { color: '#34C759' }]}>Passwords match</Text>
                </View>
              ) : (
                <View style={styles.matchRow}>
                  <Ionicons name="close-circle" size={16} color="#FF3B30" />
                  <Text style={[styles.matchText, { color: '#FF3B30' }]}>Passwords do not match</Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Change Password Button */}
        <TouchableOpacity
          style={[
            styles.changeButton,
            isLoading && styles.changeButtonDisabled,
          ]}
          onPress={handleChangePassword}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.changeButtonText}>Change Password</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    marginRight: 40,
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 24,
  },
  inputContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  input: {
    flex: 1,
    fontSize: 16,
    marginLeft: 12,
  },
  eyeIcon: {
    padding: 4,
  },
  strengthContainer: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  strengthBarContainer: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(0,0,0,0.1)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  strengthBar: {
    height: '100%',
    borderRadius: 2,
  },
  strengthLabel: {
    fontSize: 13,
    fontWeight: '500',
    minWidth: 60,
    textAlign: 'right',
  },
  matchContainer: {
    marginTop: 8,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  matchText: {
    fontSize: 13,
    fontWeight: '500',
  },
  changeButton: {
    backgroundColor: '#FF6B9D',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  changeButtonDisabled: {
    opacity: 0.6,
  },
  changeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
