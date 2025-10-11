import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import ErrorBoundary from '../components/ErrorBoundary';
import BanNotificationModal from '../components/BanNotificationModal';
import { useBanCheck } from '../lib/hooks/useBanCheck';
import { useEffect } from 'react';
import { logger } from '../lib/utils/logger';

// Root navigation layout with ban check
function RootLayoutNav() {
  const { banStatus } = useBanCheck();

  useEffect(() => {
    logger.log('🚨 BAN STATUS UPDATE:', {
      isBanned: banStatus.isBanned,
      userId: banStatus.userId,
      username: banStatus.username,
    });
  }, [banStatus.isBanned, banStatus.userId, banStatus.username]);

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
        }}
      >
        {/* Let expo-router auto-generate routes from file structure */}
      </Stack>

      {/* Ban notification modal - shown when user is banned */}
      {banStatus.isBanned && (
        <BanNotificationModal
          visible={true}
          userId={banStatus.userId || ''}
          username={banStatus.username || undefined}
        />
      )}
    </>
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
