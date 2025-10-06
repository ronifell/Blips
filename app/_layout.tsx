import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '../lib/contexts/AuthContext';
import { View, ActivityIndicator, StyleSheet } from 'react-native';

function RootLayoutNav() {
  const { session, isLoading, isBypassed } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === 'auth';
    const onWelcome = segments[0] === 'welcome';

    if (!session && !isBypassed && !inAuthGroup && !onWelcome) {
      // Redirect to welcome screen if not authenticated and not bypassed
      router.replace('/welcome');
    } else if ((session || isBypassed) && (inAuthGroup || onWelcome)) {
      // Redirect to app if already authenticated or bypassed
      router.replace('/(tabs)');
    }
  }, [session, segments, isLoading, isBypassed]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: '#000',
        },
      }}
    >
      <Stack.Screen name="welcome" options={{ headerShown: false }} />
      <Stack.Screen name="auth/login" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="blip/index" options={{ headerShown: false }} />
      <Stack.Screen name="blip/record" options={{ headerShown: false }} />
      <Stack.Screen name="blip/viewer" options={{ headerShown: false }} />
      <Stack.Screen name="blip/schedule" options={{ headerShown: false }} />
      <Stack.Screen name="chats/index" options={{ headerShown: false }} />
      <Stack.Screen name="chats/[conversationId]" options={{ headerShown: false }} />
      <Stack.Screen name="MapScreen" options={{ headerShown: false }} />
      <Stack.Screen name="profile/[userId]" options={{ headerShown: false }} />
      <Stack.Screen name="people" options={{ headerShown: false }} />
      <Stack.Screen name="friend-requests" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
