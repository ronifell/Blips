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

export default function ChangeEmailScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();

  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleChangeEmail = async () => {
    if (!newEmail || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(newEmail)) {
      Alert.alert('Error', 'Please enter a valid email address');
      return;
    }

    setIsLoading(true);

    try {
      // Verify password first by attempting to sign in
      const currentEmail = user?.email;
      if (!currentEmail) {
        throw new Error('No current email found');
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: currentEmail,
        password: password,
      });

      if (signInError) {
        Alert.alert('Error', 'Incorrect password');
        setIsLoading(false);
        return;
      }

      // Update email (Supabase will send a confirmation email to the new address)
      // Note: public.users table will be automatically updated via database trigger
      // when the user verifies the new email
      const { error } = await supabase.auth.updateUser({
        email: newEmail,
      });

      if (error) throw error;

      Alert.alert(
        'Verification Email Sent',
        `We've sent a confirmation link to ${newEmail}. Please check your email and click the link to verify your new email address.`,
        [
          {
            text: 'OK',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (error: any) {
      logger.error('Error changing email:', error);
      Alert.alert('Error', error.message || 'Failed to change email');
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
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Change Email</Text>
        <View style={styles.placeholder} />
      </View>

      <View style={styles.content}>
        <Text style={[styles.description, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
          Enter your new email address and your current password to confirm the change. You'll need to verify your new email before it takes effect.
        </Text>

        {/* Current Email Display */}
        <View style={styles.inputContainer}>
          <Text style={[styles.label, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>Current Email</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <Text style={[styles.currentEmailText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
              {user?.email}
            </Text>
          </View>
        </View>

        {/* New Email Input */}
        <View style={styles.inputContainer}>
          <Text style={[styles.label, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>New Email</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <Ionicons name="mail-outline" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            <TextInput
              style={[styles.input, { color: isDarkMode ? '#FFFFFF' : '#333' }]}
              placeholder="Enter new email"
              placeholderTextColor={isDarkMode ? '#666' : '#999'}
              value={newEmail}
              onChangeText={setNewEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>

        {/* Password Input */}
        <View style={styles.inputContainer}>
          <Text style={[styles.label, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>Current Password</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <Ionicons name="lock-closed-outline" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            <TextInput
              style={[styles.input, { color: isDarkMode ? '#FFFFFF' : '#333' }]}
              placeholder="Enter your password"
              placeholderTextColor={isDarkMode ? '#666' : '#999'}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeIcon}>
              <Ionicons
                name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                size={20}
                color={isDarkMode ? '#A0A0A0' : '#999'}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Change Email Button */}
        <TouchableOpacity
          style={[
            styles.changeButton,
            isLoading && styles.changeButtonDisabled,
          ]}
          onPress={handleChangeEmail}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.changeButtonText}>Change Email</Text>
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
  currentEmailText: {
    fontSize: 16,
  },
  eyeIcon: {
    padding: 4,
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
