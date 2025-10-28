import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import { DarkModeProvider, useDarkMode } from '../lib/contexts/DarkModeContext';
import ErrorBoundary from '../components/ErrorBoundary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useNotificationHandler } from '../lib/hooks/useNotificationHandler';

// Root navigation layout
function RootLayoutNav() {
  // Handle push notification taps
  useNotificationHandler();

  // Get dark mode state for dynamic background
  const { isDarkMode } = useDarkMode();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'default',
        contentStyle: {
          backgroundColor: isDarkMode ? '#1A1A1A' : '#FFFFFF', // Match time-based theme
        },
      }}
    >
      {/* Let expo-router auto-generate routes from file structure */}
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <AuthProvider>
            <DarkModeProvider>
              <RootLayoutNav />
            </DarkModeProvider>
          </AuthProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
