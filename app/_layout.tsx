import { useState } from 'react';
import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import { DarkModeProvider } from '../lib/contexts/DarkModeContext';
import ErrorBoundary from '../components/ErrorBoundary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useNotificationHandler } from '../lib/hooks/useNotificationHandler';
import { isDaytime } from '../lib/mapStyles';

// Root navigation layout
function RootLayoutNav() {
  // Handle push notification taps
  useNotificationHandler();

  // Initialize background color once (lazy initialization to avoid render-time issues)
  const [backgroundColor] = useState(() => isDaytime() ? '#FFFFFF' : '#1A1A1A');

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor,
        },
        animation: 'default',
      }}
    >
      {/* Let expo-router auto-generate routes from file structure */}
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AuthProvider>
          <DarkModeProvider>
            <RootLayoutNav />
          </DarkModeProvider>
        </AuthProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
