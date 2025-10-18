import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import { DarkModeProvider } from '../lib/contexts/DarkModeContext';
import ErrorBoundary from '../components/ErrorBoundary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// import { useNotificationHandler } from '../lib/hooks/useNotificationHandler';

// Root navigation layout
function RootLayoutNav() {
  // Handle push notification taps
  // TEMPORARILY DISABLED to test if this is causing the React error
  // useNotificationHandler();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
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
