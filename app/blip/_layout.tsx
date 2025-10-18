import { useMemo } from 'react';
import { Stack } from 'expo-router';

export default function BlipLayout() {
  const screenOptions = useMemo(
    () => ({
      headerShown: false,
      contentStyle: {
        backgroundColor: '#000000', // Always black for video viewer
      },
      animation: 'default' as const,
    }),
    []
  );

  return <Stack screenOptions={screenOptions} />;
}
