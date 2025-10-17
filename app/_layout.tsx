import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import ErrorBoundary from '../components/ErrorBoundary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useNotificationHandler } from '../lib/hooks/useNotificationHandler';

// Root navigation layout
function RootLayoutNav() {
  // Handle push notification taps
  useNotificationHandler();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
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
          <RootLayoutNav />
        </AuthProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
