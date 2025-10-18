import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Image } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { logger } from '@/lib/utils/logger';

export default function EmailConfirmationScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState('Confirming your email...');

  useEffect(() => {
    handleEmailConfirmation();
  }, []);

  const handleEmailConfirmation = async () => {
    try {
      logger.log('📧 [Email Confirm] Starting email confirmation...');
      logger.log('📧 [Email Confirm] Params:', params);

      // Get the token from URL parameters
      // Supabase sends these as 'token_hash' and 'type'
      const tokenHash = params.token_hash as string;
      const type = params.type as string;

      if (!tokenHash || type !== 'signup') {
        logger.error('📧 [Email Confirm] Missing or invalid parameters');
        setStatus('error');
        setMessage('Invalid confirmation link. Please try signing up again.');

        // Redirect to login after 3 seconds
        setTimeout(() => {
          router.replace('/auth/login');
        }, 3000);
        return;
      }

      logger.log('📧 [Email Confirm] Verifying email with token...');

      // Verify the OTP token
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'signup',
      });

      if (error) {
        logger.error('📧 [Email Confirm] Verification error:', error);
        setStatus('error');
        setMessage(`Verification failed: ${error.message}`);

        // Redirect to login after 3 seconds
        setTimeout(() => {
          router.replace('/auth/login');
        }, 3000);
        return;
      }

      if (data.session && data.user) {
        logger.log('📧 [Email Confirm] Email verified successfully! User:', data.user.id);
        setStatus('success');
        setMessage('Email confirmed! Logging you in...');

        // User is now logged in automatically
        // Wait 1 second to show success message, then redirect to app
        setTimeout(() => {
          router.replace('/tabs');
        }, 1000);
      } else {
        logger.warn('📧 [Email Confirm] No session created after verification');
        setStatus('success');
        setMessage('Email confirmed! Please log in.');

        // Redirect to login after 2 seconds
        setTimeout(() => {
          router.replace('/auth/login');
        }, 2000);
      }
    } catch (error: any) {
      logger.error('📧 [Email Confirm] Unexpected error:', error);
      setStatus('error');
      setMessage('An unexpected error occurred. Please try logging in.');

      // Redirect to login after 3 seconds
      setTimeout(() => {
        router.replace('/auth/login');
      }, 3000);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        {/* Logo */}
        <Image
          source={require('../../assets/logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />

        {/* Status Icon */}
        <View style={styles.iconContainer}>
          {status === 'verifying' && (
            <ActivityIndicator size="large" color="#FF6B9D" />
          )}
          {status === 'success' && (
            <Text style={styles.successIcon}>✓</Text>
          )}
          {status === 'error' && (
            <Text style={styles.errorIcon}>✕</Text>
          )}
        </View>

        {/* Message */}
        <Text style={styles.message}>{message}</Text>

        {/* Sub message */}
        {status === 'verifying' && (
          <Text style={styles.subMessage}>This should only take a moment...</Text>
        )}
        {status === 'success' && (
          <Text style={styles.subMessage}>Redirecting you now...</Text>
        )}
        {status === 'error' && (
          <Text style={styles.subMessage}>You'll be redirected to login...</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  content: {
    alignItems: 'center',
    maxWidth: 400,
  },
  logo: {
    width: 300,
    height: 120,
    marginBottom: 40,
  },
  iconContainer: {
    marginBottom: 24,
  },
  successIcon: {
    fontSize: 72,
    color: '#4CAF50',
  },
  errorIcon: {
    fontSize: 72,
    color: '#F44336',
  },
  message: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 12,
  },
  subMessage: {
    fontSize: 14,
    color: '#777',
    textAlign: 'center',
  },
});
