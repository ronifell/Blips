import { Stack } from 'expo-router';
import { isDaytime } from '../../lib/mapStyles';

// Calculate background once at module load time
const INITIAL_BACKGROUND_COLOR = isDaytime() ? '#F5F5F5' : '#1A1A1A';

export default function MessagesLayout() {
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
