import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import ErrorBoundary from '../components/ErrorBoundary';

// Root navigation layout
function RootLayoutNav() {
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
    <ErrorBoundary>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </ErrorBoundary>
  );
}
