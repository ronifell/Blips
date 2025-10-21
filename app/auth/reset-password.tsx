import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Image,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { supabase } from '../../lib/supabase';
import { LinearGradient } from 'expo-linear-gradient';
import { logger } from '@/lib/utils/logger';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isEstablishingSession, setIsEstablishingSession] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  useEffect(() => {
    // Log screen loaded and handle token exchange from URL
    logger.log('🔐 [Reset Password] Screen loaded');
    logger.log('🔐 [Reset Password] Route params:', JSON.stringify(params));

    let isMounted = true;
    let urlListener: any = null;

    // Helper function to parse tokens from URL
    const parseTokensFromURL = (url: string | null): { accessToken: string; refreshToken: string } | null => {
      if (!url) {
        logger.log('🔐 [Reset Password] No URL provided to parse');
        return null;
      }

      logger.log('🔐 [Reset Password] Parsing URL:', url);

      try {
        let accessToken = '';
        let refreshToken = '';

        // Check for hash fragment (Supabase format: #access_token=xxx&refresh_token=yyy)
        if (url.includes('#')) {
          const hashPart = url.split('#')[1];
          logger.log('🔐 [Reset Password] Found hash fragment:', hashPart);

          const hashParams = new URLSearchParams(hashPart);
          accessToken = hashParams.get('access_token') || '';
          refreshToken = hashParams.get('refresh_token') || '';

          if (accessToken) {
            logger.log('🔐 [Reset Password] ✅ Successfully parsed tokens from hash fragment');
            logger.log('🔐 [Reset Password]   Access token (first 20 chars):', accessToken.substring(0, 20) + '...');
            logger.log('🔐 [Reset Password]   Refresh token (first 20 chars):', refreshToken ? refreshToken.substring(0, 20) + '...' : 'none');
            return { accessToken, refreshToken };
          }
        }

        // Check for query params (alternative format: ?access_token=xxx&refresh_token=yyy)
        if (url.includes('?')) {
          const queryPart = url.split('?')[1].split('#')[0]; // Get query params, ignore hash
          logger.log('🔐 [Reset Password] Found query params:', queryPart);

          const queryParams = new URLSearchParams(queryPart);
          accessToken = queryParams.get('access_token') || '';
          refreshToken = queryParams.get('refresh_token') || '';

          // URLSearchParams.get() already decodes URL encoding
          if (accessToken) {
            logger.log('🔐 [Reset Password] ✅ Successfully parsed tokens from query params');
            logger.log('🔐 [Reset Password]   Access token (first 20 chars):', accessToken.substring(0, 20) + '...');
            logger.log('🔐 [Reset Password]   Access token length:', accessToken.length);
            logger.log('🔐 [Reset Password]   Refresh token (first 20 chars):', refreshToken ? refreshToken.substring(0, 20) + '...' : 'none');
            return { accessToken, refreshToken };
          }
        }

        logger.warn('🔐 [Reset Password] ⚠️ No tokens found in URL');
        return null;
      } catch (error) {
        logger.error('🔐 [Reset Password] ❌ Error parsing URL:', error);
        return null;
      }
    };

    // Main token exchange handler
    const handleTokenExchange = async (url: string | null) => {
      if (!isMounted) {
        logger.log('🔐 [Reset Password] Component unmounted, aborting token exchange');
        return;
      }

      // Try to get tokens from route params first (expo-router parses deep links automatically)
      let accessToken = params.access_token as string;
      let refreshToken = params.refresh_token as string;

      logger.log('🔐 [Reset Password] Checking route params...');
      logger.log('🔐 [Reset Password]   access_token from params:', accessToken ? `${accessToken.substring(0, 20)}... (length: ${accessToken.length})` : 'none');
      logger.log('🔐 [Reset Password]   refresh_token from params:', refreshToken ? `${refreshToken.substring(0, 20)}... (length: ${refreshToken.length})` : 'none');

      // If not in route params, try parsing from URL
      if (!accessToken && url) {
        logger.log('🔐 [Reset Password] No tokens in params, trying to parse URL...');
        const tokens = parseTokensFromURL(url);
        if (tokens) {
          accessToken = tokens.accessToken;
          refreshToken = tokens.refreshToken;
        }
      }

      if (!accessToken) {
        logger.error('🔐 [Reset Password] ❌ FAILED: No access token found anywhere');
        logger.error('🔐 [Reset Password]   - Not in route params');
        logger.error('🔐 [Reset Password]   - Not in URL hash fragment');
        logger.error('🔐 [Reset Password]   - Not in URL query params');
        logger.error('🔐 [Reset Password] URL received:', url || 'null');
        logger.error('🔐 [Reset Password] Route params:', JSON.stringify(params));

        if (isMounted) {
          // Add debugging info to error message (temporary - remove in production)
          const debugInfo = `\n\nDebug:\nURL: ${url || 'none'}\nParams: ${JSON.stringify(params).substring(0, 100)}`;
          setSessionError('Invalid reset link. Please request a new password reset.' + debugInfo);
          setIsEstablishingSession(false);
        }
        return;
      }

      logger.log('🔐 [Reset Password] 🔄 Establishing session with tokens...');
      logger.log('🔐 [Reset Password] Token info:');
      logger.log('🔐 [Reset Password]   Access token length:', accessToken.length);
      logger.log('🔐 [Reset Password]   Refresh token:', refreshToken ? 'present' : 'missing');
      logger.log('🔐 [Reset Password]   Type:', type);

      try {
        // Use setSession() which is the correct method for password recovery tokens
        // These are JWT access tokens, not OTP codes
        logger.log('🔐 [Reset Password] Calling supabase.auth.setSession()...');

        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken || '',
        });

        if (!isMounted) {
          logger.log('🔐 [Reset Password] Component unmounted during session setup, aborting');
          return;
        }

        if (error) {
          logger.error('🔐 [Reset Password] ❌ Session error:', error.message);
          logger.error('🔐 [Reset Password] Error details:', JSON.stringify(error));

          // Add debugging info to error message
          const debugInfo = `\n\nDebug:\nError: ${error.message}\nToken length: ${accessToken.length}\nHas refresh: ${!!refreshToken}`;
          setSessionError('Your reset link has expired or is invalid.' + debugInfo);
          setSessionReady(false);
        } else if (data.session) {
          logger.log('🔐 [Reset Password] ✅ SUCCESS! Session established');
          logger.log('🔐 [Reset Password] User ID:', data.session.user.id);
          logger.log('🔐 [Reset Password] User email:', data.session.user.email);
          setSessionReady(true);
          setSessionError(null);
        } else {
          logger.error('🔐 [Reset Password] ❌ No session returned');
          setSessionError('Failed to establish session. Please try again.');
          setSessionReady(false);
        }
      } catch (error: any) {
        logger.error('🔐 [Reset Password] ❌ Exception during session setup:', error.message);
        logger.error('🔐 [Reset Password] Stack:', error.stack);

        if (isMounted) {
          const debugInfo = `\n\nDebug:\nException: ${error.message}\nToken length: ${accessToken.length}`;
          setSessionError('An error occurred. Please try again.' + debugInfo);
          setSessionReady(false);
        }
      } finally {
        if (isMounted) {
          setIsEstablishingSession(false);
        }
      }
    };

    // Initialize: Try to get URL from multiple sources
    const initialize = async () => {
      logger.log('🔐 [Reset Password] 🚀 Initializing password reset flow...');

      // Source 1: Try getInitialURL (works when app was closed)
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          logger.log('🔐 [Reset Password] 📱 Got URL from getInitialURL (app was closed)');
          await handleTokenExchange(initialUrl);
          return; // Success, exit early
        } else {
          logger.log('🔐 [Reset Password] ℹ️ No initial URL (app was already running)');
        }
      } catch (error) {
        logger.error('🔐 [Reset Password] Error getting initial URL:', error);
      }

      // Source 2: Try route params (if expo-router managed to parse them)
      if (params.access_token) {
        logger.log('🔐 [Reset Password] 📱 Got tokens from route params');
        await handleTokenExchange(null);
        return; // Success, exit early
      }

      // Source 3: Set up URL event listener (for when app was already running)
      logger.log('🔐 [Reset Password] 👂 Setting up URL event listener...');
      urlListener = Linking.addEventListener('url', (event) => {
        logger.log('🔐 [Reset Password] 📱 Got URL from event listener:', event.url);
        handleTokenExchange(event.url);
      });

      // If we reach here and still no tokens, show error after a delay
      // (give the URL listener a chance to fire)
      setTimeout(() => {
        if (isMounted && !params.access_token) {
          logger.error('🔐 [Reset Password] ❌ Timeout: No tokens received after 3 seconds');
          handleTokenExchange(null); // This will trigger the error message
        }
      }, 3000);
    };

    initialize();

    // Cleanup
    return () => {
      isMounted = false;
      if (urlListener) {
        urlListener.remove();
        logger.log('🔐 [Reset Password] Removed URL event listener');
      }
    };
  }, [params]);

  const handleResetPassword = async () => {
    if (!newPassword || !confirmPassword) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    if (newPassword.length < 6) {
      Alert.alert('Error', 'Password must be at least 6 characters');
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match');
      return;
    }

    setIsLoading(true);
    try {
      logger.log('🔐 [Reset Password] Updating password...');

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        logger.error('🔐 [Reset Password] Error:', error);
        Alert.alert('Error', error.message);
        return;
      }

      logger.log('🔐 [Reset Password] Password updated successfully');

      // CRITICAL: Sign out completely before redirecting to login
      // This prevents the broken session state
      logger.log('🔐 [Reset Password] Signing out to clear session...');
      await supabase.auth.signOut();
      logger.log('🔐 [Reset Password] Session cleared');

      Alert.alert(
        'Success!',
        'Your password has been reset successfully. Please log in with your new password.',
        [
          {
            text: 'OK',
            onPress: () => router.replace('/auth/login'),
          },
        ]
      );
    } catch (error: any) {
      logger.error('🔐 [Reset Password] Unexpected error:', error);
      Alert.alert('Error', error.message || 'An unexpected error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  // Show loading screen while establishing session
  if (isEstablishingSession) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <Image
          source={require('../../assets/logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <ActivityIndicator size="large" color="#FF6B9D" />
        <Text style={styles.loadingText}>Verifying reset link...</Text>
      </View>
    );
  }

  // Show error screen if session failed
  if (sessionError) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <Image
          source={require('../../assets/logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.errorTitle}>Link Invalid or Expired</Text>
        <Text style={styles.errorText}>{sessionError}</Text>
        <TouchableOpacity
          onPress={() => router.replace('/auth/login')}
          style={styles.gradientButtonWrapper}
        >
          <LinearGradient
            colors={['#FF6B9D', '#FFA06B']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.gradientButton}
          >
            <Text style={styles.gradientButtonText}>Back to Login</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.content}>
        {/* Logo */}
        <Image
          source={require('../../assets/logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />

        {/* Title */}
        <Text style={styles.title}>Reset Password</Text>
        <Text style={styles.subtitle}>
          Enter your new password below.
        </Text>

        {/* New Password Input */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>New Password</Text>
          <View style={styles.inputWrapper}>
            <Text style={styles.inputIcon}>🔑</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter new password"
              placeholderTextColor="#999"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={() => setShowPassword(!showPassword)}
              style={styles.eyeIcon}
            >
              <Text>{showPassword ? '👁️' : '👁️‍🗨️'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Confirm Password Input */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Confirm Password</Text>
          <View style={styles.inputWrapper}>
            <Text style={styles.inputIcon}>🔑</Text>
            <TextInput
              style={styles.input}
              placeholder="Confirm new password"
              placeholderTextColor="#999"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={() => setShowConfirmPassword(!showConfirmPassword)}
              style={styles.eyeIcon}
            >
              <Text>{showConfirmPassword ? '👁️' : '👁️‍🗨️'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Reset Button */}
        <TouchableOpacity
          onPress={handleResetPassword}
          disabled={isLoading}
          style={styles.gradientButtonWrapper}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={['#FF6B9D', '#FFA06B']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.gradientButton}
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.gradientButtonText}>Reset Password</Text>
            )}
          </LinearGradient>
        </TouchableOpacity>

        {/* Back to Login */}
        <TouchableOpacity
          onPress={() => router.replace('/auth/login')}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>Back to Login</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#777',
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 24,
    marginBottom: 12,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 16,
    color: '#777',
    marginBottom: 32,
    textAlign: 'center',
    lineHeight: 22,
  },
  logo: {
    width: 300,
    height: 120,
    alignSelf: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: '#777',
    marginBottom: 40,
    lineHeight: 22,
    textAlign: 'center',
  },
  inputContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    color: '#555',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  inputIcon: {
    marginRight: 12,
    fontSize: 18,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
    color: '#333',
  },
  eyeIcon: {
    padding: 8,
  },
  gradientButtonWrapper: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
    marginTop: 8,
  },
  gradientButton: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradientButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  backButton: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  backButtonText: {
    fontSize: 15,
    color: '#4A90E2',
    fontWeight: '600',
  },
});
