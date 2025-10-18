import { Stack } from 'expo-router';
import { isDaytime } from '../../lib/mapStyles';

export default function MessagesLayout() {
  // Check if it's daytime to set background (don't use context to avoid state update errors)
  const isDay = isDaytime();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: isDay ? '#F5F5F5' : '#1A1A1A',
        },
        animation: 'default',
      }}
    />
  );
}
