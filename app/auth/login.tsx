import React, { useState } from 'react';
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
  ScrollView,
  Keyboard,
  Image,
  ImageBackground,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { createUserProfile } from '../../lib/services/auth';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../../lib/contexts/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { logger } from '@/lib/utils/logger';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const router = useRouter();
  const { setBypass } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const handleSignIn = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    setIsLoading(true);
    try {
      // CRITICAL FIX: Clear any existing invalid session before login
      logger.log('🔐 [Login] Clearing any existing session before login...');
      await supabase.auth.signOut();

      let loginEmail = email.trim();

      // Check if input is username (no @ symbol)
      if (!loginEmail.includes('@')) {
        // Look up email by username
        logger.log('🔐 [Login] Looking up email for username:', loginEmail);

        // Add 5-second timeout to username lookup query
        const lookupPromise = supabase
          .from('users')
          .select('email')
          .eq('username', loginEmail)
          .maybeSingle();

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Username lookup timeout')), 5000)
        );

        try {
          const { data: userData, error: userError } = await Promise.race([
            lookupPromise,
            timeoutPromise
          ]);

          if (userError) {
            logger.error('🔐 [Login] Error looking up username:', userError);
            Alert.alert('Sign In Failed', `Database error: ${userError.message}`);
            setIsLoading(false);
            return;
          }

          if (userData?.email) {
            logger.log('🔐 [Login] Found email for username:', userData.email);
            loginEmail = userData.email;
          } else {
            logger.warn('🔐 [Login] Username not found in database:', loginEmail);
            Alert.alert('Sign In Failed', `Username "${loginEmail}" not found. Please check your username or use your email address.`);
            setIsLoading(false);
            return;
          }
        } catch (error: any) {
          if (error.message === 'Username lookup timeout') {
            logger.error('🔐 [Login] Username lookup timed out after 5s');
            Alert.alert('Sign In Failed', 'Login request timed out. Please check your connection and try again.');
          } else {
            logger.error('🔐 [Login] Unexpected error during username lookup:', error);
            Alert.alert('Sign In Failed', 'An error occurred during login. Please try again.');
          }
          setIsLoading(false);
          return;
        }
      }

      logger.log('🔐 [Login] Attempting sign in...');
      const { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: password,
      });

      if (error) {
        Alert.alert('Sign In Failed', error.message);
        return;
      }

      if (data.user) {
        // Check if user is banned before allowing access
        logger.log('🔐 [Login] Checking ban status...');

        // Add 5-second timeout to ban check query
        const banCheckPromise = supabase
          .from('users')
          .select('is_banned, username')
          .eq('id', data.user.id)
          .maybeSingle();

        const banCheckTimeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Ban check timeout')), 5000)
        );

        try {
          const { data: userData, error: userError } = await Promise.race([
            banCheckPromise,
            banCheckTimeout
          ]);

          if (userError) {
            logger.error('🔐 [Login] Error checking ban status:', userError);
            // Don't block login on database errors - let useBanCheck handle it
            logger.log('🔐 [Login] Proceeding despite error, useBanCheck will handle ban detection');
          }

          if (userData?.is_banned) {
            logger.warn('🔐 [Login] User is banned');
            // Don't navigate - let _layout.tsx show the ban modal
            // The auth state change will trigger useBanCheck to show the modal
            setIsLoading(false);
            return;
          }
        } catch (error: any) {
          if (error.message === 'Ban check timeout') {
            logger.warn('🔐 [Login] Ban check timed out after 5s, proceeding with login');
            // Don't block login on timeout - let useBanCheck handle it later
          } else {
            logger.error('🔐 [Login] Unexpected error during ban check:', error);
            // Don't block login on errors - let useBanCheck handle it
          }
        }

        logger.log('🔐 [Login] User is not banned, login successful');
        logger.log('🔐 [Login] Navigating to /tabs');

        // Navigate to tabs after successful login
        router.replace('/tabs');
      }
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignUp = async () => {
    if (!email || !password || !username) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    if (password.length < 6) {
      Alert.alert('Error', 'Password must be at least 6 characters');
      return;
    }

    setIsLoading(true);
    try {
      // Clear any existing session before signup
      logger.log('🔐 [SignUp] Clearing any existing session before signup...');
      await supabase.auth.signOut();
      logger.log('🔐 [SignUp] Session cleared, calling signUp...');

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password: password,
        options: {
          emailRedirectTo: 'blipss://auth/confirm',
          data: {
            username: username.trim(),
          }
        }
      });

      logger.log('🔐 [SignUp] SignUp response received');
      logger.log('🔐 [SignUp] Data:', JSON.stringify(data, null, 2));
      logger.log('🔐 [SignUp] Error:', error);

      if (error) {
        logger.error('🔐 [SignUp] Error during signup:', error);
        Alert.alert('Sign Up Failed', error.message);
        setIsLoading(false);
        return;
      }

      logger.log('🔐 [SignUp] No error, checking user...');
      if (data.user) {
        logger.log('🔐 [SignUp] User exists:', data.user.id);
        // Profile is automatically created by database trigger
        // No need to manually create it here

        // Check if email confirmation is required
        if (data.session) {
          // User is automatically logged in (no email confirmation required)
          Alert.alert(
            'Success!',
            'Account created successfully!',
            [
              {
                text: 'OK',
                onPress: () => {
                  router.replace('/tabs');
                },
              },
            ]
          );
        } else {
          // Email confirmation required
          Alert.alert(
            'Check Your Email',
            'We sent you a confirmation email. Please click the link to verify your account, then sign in.',
            [
              {
                text: 'OK',
                onPress: () => {
                  setIsSignUp(false);
                  setEmail('');
                  setPassword('');
                  setUsername('');
                },
              },
            ]
          );
        }
      }
    } catch (error: any) {
      logger.error('🔐 [SignUp] Caught exception:', error);
      logger.error('🔐 [SignUp] Error message:', error?.message);
      logger.error('🔐 [SignUp] Error stack:', error?.stack);
      Alert.alert('Error', error?.message || 'Unknown error occurred');
    } finally {
      logger.log('🔐 [SignUp] Finally block - setting loading to false');
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    Alert.alert(
      'Google Sign In',
      'Google Sign-In will be available in the production version of the app. For now, please use email/password to sign in.',
      [{ text: 'OK' }]
    );
  };

  const handleFacebookSignIn = async () => {
    Alert.alert(
      'Facebook Sign In',
      'Facebook Sign-In will be available in the production version of the app. For now, please use email/password to sign in.',
      [{ text: 'OK' }]
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
        {/* Logo */}
        <View style={styles.logoContainer}>
          <Image
            source={require('../../assets/logo.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />
        </View>

        {/* Title */}
        <Text style={styles.title}>
          {isSignUp ? 'Create Account' : 'Get Started Is Easy !'}
        </Text>
        <Text style={styles.subtitle}>
          Drop video moments at real-world locations
        </Text>

        {/* Toggle between Sign In and Sign Up */}
        <TouchableOpacity
          onPress={() => {
            Keyboard.dismiss();
            setIsSignUp(!isSignUp);
            setUsername('');
            setEmail('');
            setPassword('');
          }}
          style={styles.modeToggleButton}
        >
          <Text style={styles.modeToggleText}>
            {isSignUp ? 'Back to Sign In' : 'Create New Account'}
          </Text>
        </TouchableOpacity>

        {/* Or sign in with text - Show only on Sign In */}
        {!isSignUp && (
          <Text style={styles.orSignInText}>or sign in with</Text>
        )}

        {/* Form */}
        <View style={styles.form}>
          {/* Username (Sign Up only) */}
          {isSignUp && (
            <View style={styles.inputContainer}>
              <Text style={styles.label}>Username</Text>
              <View style={styles.inputWrapper}>
                <Text style={styles.inputIcon}>👤</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Username"
                  placeholderTextColor="#999"
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>
          )}

          {/* Email */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>{isSignUp ? 'Email' : 'Email or Username'}</Text>
            <View style={styles.inputWrapper}>
              <Text style={styles.inputIcon}>👤</Text>
              <TextInput
                style={styles.input}
                placeholder={isSignUp ? "Email" : "Email or Username"}
                placeholderTextColor="#999"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType={isSignUp ? "email-address" : "default"}
                autoCorrect={false}
              />
            </View>
          </View>

          {/* Password */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.inputWrapper}>
              <Text style={styles.inputIcon}>🔑</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter Password"
                placeholderTextColor="#999"
                value={password}
                onChangeText={setPassword}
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

          {/* Remember me & Forgot Password */}
          {!isSignUp && (
            <View style={styles.optionsRow}>
              <TouchableOpacity
                style={styles.rememberMe}
                onPress={() => setRememberMe(!rememberMe)}
              >
                <View style={styles.checkbox}>
                  {rememberMe && <View style={styles.checkboxFilled} />}
                </View>
                <Text style={styles.rememberMeText}>Remember me</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => router.push('/auth/forgot-password')}>
                <Text style={styles.forgotPassword}>Forget Password ?</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Login/Sign Up Button */}
          <TouchableOpacity
            onPress={isSignUp ? handleSignUp : handleSignIn}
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
                <Text style={styles.gradientButtonText}>
                  {isSignUp ? 'Sign Up' : 'Login'}
                </Text>
              )}
            </LinearGradient>
          </TouchableOpacity>

          {/* Divider */}
          {!isSignUp && (
            <>
              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* Social Buttons */}
              <View style={styles.socialButtons}>
                <TouchableOpacity style={styles.socialButton} onPress={handleGoogleSignIn}>
                  <Ionicons name="logo-google" size={24} color="#DB4437" />
                </TouchableOpacity>
                <TouchableOpacity style={styles.socialButton} onPress={handleFacebookSignIn}>
                  <Ionicons name="logo-facebook" size={24} color="#4267B2" />
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 40,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 8,
  },
  logoImage: {
    width: 500,
    height: 200,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: '#777',
    marginBottom: 16,
    lineHeight: 20,
  },
  form: {
    width: '100%',
  },
  inputContainer: {
    marginBottom: 12,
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
  optionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  rememberMe: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#ddd',
    marginRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxFilled: {
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#FF6B9D',
  },
  rememberMeText: {
    fontSize: 14,
    color: '#555',
  },
  forgotPassword: {
    fontSize: 14,
    color: '#555',
    textDecorationLine: 'underline',
  },
  gradientButtonWrapper: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12,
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
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#ddd',
  },
  dividerText: {
    marginHorizontal: 16,
    color: '#999',
    fontSize: 14,
  },
  socialButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 12,
  },
  socialButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  socialIcon: {
    fontSize: 24,
  },
  modeToggleButton: {
    width: '100%',
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: '#4A90E2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  modeToggleText: {
    fontSize: 16,
    color: '#4A90E2',
    fontWeight: 'bold',
  },
  orSignInText: {
    fontSize: 14,
    color: '#777',
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 24,
  },
});
