import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';

// CRITICAL FIX: In production builds (TestFlight, etc), environment variables
// are NOT available via process.env. They must be passed through app.config.js
// extra section and accessed via Constants.expoConfig.extra
const getEnvVar = (key: string): string => {
  // First try expo-constants extra config (works in production builds)
  const extraConfig = Constants.expoConfig?.extra;
  if (extraConfig) {
    if (key === 'EXPO_PUBLIC_SUPABASE_URL' && extraConfig.supabaseUrl) {
      return extraConfig.supabaseUrl;
    }
    if (key === 'EXPO_PUBLIC_SUPABASE_ANON_KEY' && extraConfig.supabaseAnonKey) {
      return extraConfig.supabaseAnonKey;
    }
  }

  // Fallback to process.env (works in development with Expo Go)
  return process.env[key] || '';
};

const supabaseUrl = getEnvVar('EXPO_PUBLIC_SUPABASE_URL');
const supabaseAnonKey = getEnvVar('EXPO_PUBLIC_SUPABASE_ANON_KEY');

// Log configuration for debugging (remove credentials from logs)
console.log('🔧 [Supabase Config]');
console.log('  URL:', supabaseUrl ? `${supabaseUrl.substring(0, 30)}...` : 'MISSING');
console.log('  Anon Key:', supabaseAnonKey ? `${supabaseAnonKey.substring(0, 20)}...` : 'MISSING');

// Validate configuration
if (!supabaseUrl || !supabaseAnonKey) {
  console.error('❌ CRITICAL: Supabase configuration is missing!');
  console.error('  URL present:', !!supabaseUrl);
  console.error('  Anon Key present:', !!supabaseAnonKey);
  console.error('  Extra config:', Constants.expoConfig?.extra);
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
