import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/contexts/AuthContext';
import ErrorBoundary from '../components/ErrorBoundary';
import BanNotificationModal from '../components/BanNotificationModal';
import { useBanCheck } from '../lib/hooks/useBanCheck';
import { useEffect } from 'react';
import { logger } from '../lib/utils/logger';
import { View, ActivityIndicator, StyleSheet } from 'react-native';

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
});

// Root navigation layout with ban check
function RootLayoutNav() {
  const { banStatus, isChecking, refreshBanStatus } = useBanCheck();

  useEffect(() => {
    logger.log('🚨 BAN STATUS UPDATE:', {
      isBanned: banStatus.isBanned,
      userId: banStatus.userId,
      username: banStatus.username,
      isChecking,
    });
  }, [banStatus.isBanned, banStatus.userId, banStatus.username, isChecking]);

  // Show loading screen while checking ban status
  if (isChecking) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B9D" />
      </View>
    );
  }

  // If user is banned, show ONLY the ban modal (no app navigation)
  if (banStatus.isBanned) {
    return (
      <View style={styles.container}>
        <BanNotificationModal
          visible={true}
          userId={banStatus.userId || ''}
          username={banStatus.username || undefined}
          onRefresh={refreshBanStatus}
        />
      </View>
    );
  }

  // User is not banned, show normal app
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
