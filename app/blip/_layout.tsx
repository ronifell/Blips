import { Stack } from 'expo-router';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';

export default function BlipLayout() {
  const { isDarkMode } = useDarkMode();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: isDarkMode ? '#000000' : '#000000', // Always black for video viewer
        },
        animation: 'default',
      }}
    />
  );
}
