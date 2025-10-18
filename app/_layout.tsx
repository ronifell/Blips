import { useMemo } from 'react';
import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import { DarkModeProvider, useDarkMode } from '../lib/contexts/DarkModeContext';
import ErrorBoundary from '../components/ErrorBoundary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useNotificationHandler } from '../lib/hooks/useNotificationHandler';

// Root navigation layout
function RootLayoutNav() {
  // Handle push notification taps
  useNotificationHandler();

  // Get dark mode state to prevent white flash during transitions
  const { isDarkMode } = useDarkMode();

  const screenOptions = useMemo(
    () => ({
      headerShown: false,
      contentStyle: {
        backgroundColor: isDarkMode ? '#1A1A1A' : '#FFFFFF',
      },
      animation: 'default' as const,
    }),
    [isDarkMode]
  );

  return (
    <Stack screenOptions={screenOptions}>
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
