import { useMemo } from 'react';
import { Stack } from 'expo-router';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';

export default function ProfileLayout() {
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

  return <Stack screenOptions={screenOptions} />;
}
