import { Stack } from 'expo-router';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';

export default function MessagesLayout() {
  const { isDarkMode } = useDarkMode();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5',
        },
        animation: 'default',
      }}
    />
  );
}
