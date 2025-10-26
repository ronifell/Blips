import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import { Ionicons } from '@expo/vector-icons';
import { logger } from '@/lib/utils/logger';

interface UserSettings {
  is_private: boolean;
  email: string;
  username: string;
  allow_personalized_blips_from: string;
}

export default function SettingsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadUserSettings();
  }, []);

  const loadUserSettings = async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('users')
        .select('is_private, email, username, allow_personalized_blips_from')
        .eq('id', user.id)
        .single();

      if (error) throw error;

      setSettings(data);
    } catch (error) {
      logger.error('Error loading settings:', error);
      Alert.alert('Error', 'Failed to load settings');
    } finally {
      setIsLoading(false);
    }
  };

  const togglePrivateProfile = async (value: boolean) => {
    if (!user) return;

    try {
      const { error } = await supabase
        .from('users')
        .update({ is_private: value })
        .eq('id', user.id);

      if (error) throw error;

      setSettings(prev => prev ? { ...prev, is_private: value } : null);

      Alert.alert(
        'Profile Updated',
        value
          ? 'Your profile is now private. Only your friends can see your blips and profile.'
          : 'Your profile is now public. Anyone can see your profile and blips.'
      );
    } catch (error) {
      logger.error('Error updating privacy:', error);
      Alert.alert('Error', 'Failed to update privacy settings');
    }
  };

  const togglePersonalizedBlipsPrivacy = async (value: boolean) => {
    if (!user) return;

    try {
      const newValue = value ? 'friends_only' : 'anyone';

      const { error } = await supabase
        .from('users')
        .update({ allow_personalized_blips_from: newValue })
        .eq('id', user.id);

      if (error) throw error;

      setSettings(prev => prev ? { ...prev, allow_personalized_blips_from: newValue } : null);

      Alert.alert(
        'Personalized Blips Updated',
        value
          ? 'Only your friends can send you personalized blips.'
          : 'Anyone can send you personalized blips.'
      );
    } catch (error) {
      logger.error('Error updating personalized blips privacy:', error);
      Alert.alert('Error', 'Failed to update personalized blips settings');
    }
  };

  const handleLogout = async () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            logger.log('🚪 [Logout] Starting bulletproof logout...');

            try {
              // Try to sign out from Supabase
              logger.log('🚪 [Logout] Attempting Supabase signOut...');
              await supabase.auth.signOut();
              logger.log('🚪 [Logout] Supabase signOut successful');
            } catch (error) {
              // Log the error but continue - we'll force logout anyway
              logger.error('🚪 [Logout] Supabase signOut failed, but continuing with forced logout:', error);
            }

            try {
              // Nuclear option: Clear all AsyncStorage to ensure clean state
              logger.log('🚪 [Logout] Clearing AsyncStorage...');
              await AsyncStorage.clear();
              logger.log('🚪 [Logout] AsyncStorage cleared');
            } catch (error) {
              // Log but continue
              logger.error('🚪 [Logout] AsyncStorage clear failed, but continuing:', error);
            }

            // ALWAYS navigate to login, regardless of what happened above
            logger.log('🚪 [Logout] Navigating to login screen');
            router.replace('/auth/login');
            logger.log('🚪 [Logout] Logout complete');
          },
        },
      ]
    );
  };

  const handleResetPassword = async () => {
    if (!user?.email) {
      Alert.alert('Error', 'User email not found');
      return;
    }

    Alert.alert(
      'Reset Password',
      'We will send a password reset link to your email. You will be able to set a new password from there.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Email',
          onPress: async () => {
            try {
              logger.log('🔐 [Password Reset] Sending password reset email...');

              const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
                redirectTo: 'https://blipsdigital.com/reset-password',
              });

              if (error) {
                logger.error('🔐 [Password Reset] Error:', error);
                Alert.alert('Error', error.message);
                return;
              }

              logger.log('🔐 [Password Reset] Email sent successfully');
              Alert.alert(
                'Check Your Email',
                'We sent you a password reset link. Please check your email and click the link to reset your password.',
                [{ text: 'OK' }]
              );
            } catch (error: any) {
              logger.error('🔐 [Password Reset] Unexpected error:', error);
              Alert.alert('Error', error.message || 'An unexpected error occurred');
            }
          },
        },
      ]
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you absolutely sure? This action cannot be undone. All your blips, messages, and data will be permanently deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!user) return;

            try {
              // Call the delete_user_completely function
              const { data, error } = await supabase.rpc('delete_user_completely', {
                user_id_to_delete: user.id,
              });

              if (error) {
                logger.error('Error deleting account:', error);
                Alert.alert('Error', 'Failed to delete account: ' + error.message);
                return;
              }

              if (!data) {
                Alert.alert('Error', 'Failed to delete account. Please contact support.');
                return;
              }

              // Sign out to clear the session before showing success message
              logger.log('Account deleted successfully, signing out...');
              await supabase.auth.signOut();

              // Account deleted successfully - redirect to login
              Alert.alert(
                'Account Deleted',
                'Your account has been permanently deleted.',
                [
                  {
                    text: 'OK',
                    onPress: () => router.replace('/auth/login'),
                  },
                ]
              );
            } catch (error) {
              logger.error('Unexpected error deleting account:', error);
              Alert.alert('Error', 'An unexpected error occurred. Please try again.');
            }
          },
        },
      ]
    );
  };

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}>
        <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#FFFFFF' : '#333'} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Settings</Text>
          <View style={styles.placeholder} />
        </View>
        <View style={styles.loadingContainer}>
          <Text style={[styles.loadingText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>Loading...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#FFFFFF' : '#333'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Settings</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Account Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>ACCOUNT</Text>

          <View style={[styles.settingsGroup, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => router.push('/settings/change-email')}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="mail-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Email</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    {settings?.email}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            </TouchableOpacity>

            <View style={[styles.separator, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />

            <TouchableOpacity
              style={styles.settingItem}
              onPress={handleResetPassword}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="lock-closed-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Password</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    Reset via email
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            </TouchableOpacity>

            <View style={[styles.separator, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />

            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => router.push('/apply-verification')}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="checkmark-circle-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Get Verified</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    Apply for verification badge
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Privacy Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>PRIVACY</Text>

          <View style={[styles.settingsGroup, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <View style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <Ionicons name="lock-closed" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Private Profile</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    Only friends can see your blips
                  </Text>
                </View>
              </View>
              <Switch
                value={settings?.is_private || false}
                onValueChange={togglePrivateProfile}
                trackColor={{ false: '#767577', true: '#FF6B9D' }}
                thumbColor="#fff"
              />
            </View>

            <View style={[styles.separator, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />

            <View style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <Ionicons name="heart" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Personalized Blips Privacy</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    {settings?.allow_personalized_blips_from === 'friends_only'
                      ? 'Only friends can send you personalized blips'
                      : 'Anyone can send you personalized blips'}
                  </Text>
                </View>
              </View>
              <Switch
                value={settings?.allow_personalized_blips_from === 'friends_only'}
                onValueChange={togglePersonalizedBlipsPrivacy}
                trackColor={{ false: '#767577', true: '#FF6B9D' }}
                thumbColor="#fff"
              />
            </View>

            <View style={[styles.separator, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />

            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => router.push('/settings/blocked-users')}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="hand-left-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Blocked Users</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    Manage blocked accounts
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Notifications Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>NOTIFICATIONS</Text>

          <View style={[styles.settingsGroup, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => Alert.alert('Coming Soon', 'Notification preferences will be available in a future update.')}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="notifications-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Push Notifications</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    Manage notification preferences
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Appearance Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>APPEARANCE</Text>

          <View style={[styles.settingsGroup, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => router.push('/settings/appearance')}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="color-palette-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Theme & Map Style</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    Customize app appearance
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* About Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>ABOUT</Text>

          <View style={[styles.settingsGroup, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => Alert.alert('Blips', 'Version 1.0.0')}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="information-circle-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>App Version</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    1.0.0
                  </Text>
                </View>
              </View>
            </TouchableOpacity>

            <View style={[styles.separator, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />

            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => Alert.alert('Coming Soon', 'Terms & Privacy will be available in a future update.')}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="document-text-outline" size={22} color={isDarkMode ? '#FFFFFF' : '#333'} />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Terms & Privacy</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDarkMode ? '#A0A0A0' : '#999'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Danger Zone */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>ACCOUNT ACTIONS</Text>

          <View style={[styles.settingsGroup, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <TouchableOpacity
              style={styles.settingItem}
              onPress={handleLogout}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="log-out-outline" size={22} color="#FF6B9D" />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: '#FF6B9D' }]}>Log Out</Text>
                </View>
              </View>
            </TouchableOpacity>

            <View style={[styles.separator, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />

            <TouchableOpacity
              style={styles.settingItem}
              onPress={handleDeleteAccount}
            >
              <View style={styles.settingLeft}>
                <Ionicons name="trash-outline" size={22} color="#FF3B30" />
                <View style={styles.settingTextContainer}>
                  <Text style={[styles.settingTitle, { color: '#FF3B30' }]}>Delete Account</Text>
                  <Text style={[styles.settingSubtitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                    Permanently delete your account
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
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
    marginRight: 40, // Balance the back button
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  section: {
    marginTop: 24,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    marginLeft: 4,
  },
  settingsGroup: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingTextContainer: {
    marginLeft: 12,
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: '500',
  },
  settingSubtitle: {
    fontSize: 14,
    marginTop: 2,
  },
  separator: {
    height: 1,
    marginLeft: 50,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
  },
});
