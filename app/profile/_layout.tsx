import { Stack } from 'expo-router';
import { isDaytime } from '../../lib/mapStyles';

// Calculate background once at module load time
const INITIAL_BACKGROUND_COLOR = isDaytime() ? '#FFFFFF' : '#1A1A1A';

export default function ProfileLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: INITIAL_BACKGROUND_COLOR,
        },
        animation: 'default',
      }}
    />
  );
}
