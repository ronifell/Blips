import { Stack } from 'expo-router';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';

export default function MessagesLayout() {
  const { isDarkMode } = useDarkMode();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'default',
        contentStyle: {
          backgroundColor: isDarkMode ? '#1A1A1A' : '#FFFFFF', // Match time-based theme
        },
      }}
    />
  );
}
