import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import { DarkModeProvider } from '../lib/contexts/DarkModeContext';
import ErrorBoundary from '../components/ErrorBoundary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useNotificationHandler } from '../lib/hooks/useNotificationHandler';
import { isDaytime } from '../lib/mapStyles';

// Calculate background once at module load time
const INITIAL_BACKGROUND_COLOR = isDaytime() ? '#FFFFFF' : '#1A1A1A';

// Root navigation layout
function RootLayoutNav() {
  // Handle push notification taps
  useNotificationHandler();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: INITIAL_BACKGROUND_COLOR,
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
