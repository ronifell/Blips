import { Stack } from 'expo-router';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';

export default function TabsLayout() {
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
