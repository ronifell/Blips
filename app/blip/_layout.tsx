import { Stack } from 'expo-router';

export default function BlipLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: '#000000', // Always black for video viewer
        },
        animation: 'default',
      }}
    />
  );
}
