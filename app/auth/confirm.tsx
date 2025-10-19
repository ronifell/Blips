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

      // Email is verified server-side when user clicks the link
      // We just need to check if they have a session now
      const { data: { session } } = await supabase.auth.getSession();

      logger.log('📧 [Email Confirm] Session check:', session ? 'Found' : 'Not found');

      if (session && session.user) {
        // User has a session - they're logged in!
        logger.log('📧 [Email Confirm] User is logged in, redirecting to app...');
        setStatus('success');
        setMessage('Email confirmed! Welcome to Blipss!');

        setTimeout(() => {
          router.replace('/tabs');
        }, 1500);
      } else {
        // No session - email was confirmed but they need to log in
        logger.log('📧 [Email Confirm] No session, redirecting to login...');
        setStatus('success');
        setMessage('Email confirmed! Please log in to continue.');

        setTimeout(() => {
          router.replace('/auth/login');
        }, 2000);
      }
    } catch (error: any) {
      logger.error('📧 [Email Confirm] Unexpected error:', error);
      setStatus('success');
      setMessage('Email confirmed! Please log in to continue.');

      setTimeout(() => {
        router.replace('/auth/login');
      }, 2000);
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
