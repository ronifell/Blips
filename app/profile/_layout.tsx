import { useState } from 'react';
import { Stack } from 'expo-router';
import { isDaytime } from '../../lib/mapStyles';

export default function ProfileLayout() {
  // Initialize background color once (lazy initialization to avoid render-time issues)
  const [backgroundColor] = useState(() => isDaytime() ? '#FFFFFF' : '#1A1A1A');

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor,
        },
        animation: 'default',
      }}
    />
  );
}
