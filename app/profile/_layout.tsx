import { Stack } from 'expo-router';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';

export default function ProfileLayout() {
  const { isDarkMode } = useDarkMode();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: isDarkMode ? '#1A1A1A' : '#FFFFFF',
        },
        animation: 'default',
      }}
    />
  );
}
