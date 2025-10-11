import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  Alert,
  ActivityIndicator,
  ActionSheetIOS,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { getScheduledBlips, deleteBlip, updateBlip } from '../lib/services/blips';
import { Blip } from '../lib/types/database';
import DateTimePicker from '@react-native-community/datetimepicker';
import { logger } from '@/lib/utils/logger';

export default function ScheduledBlipsScreen() {
  const router = useRouter();
  const [blips, setBlips] = useState<Blip[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingBlipId, setEditingBlipId] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());

  useEffect(() => {
    loadScheduledBlips();
  }, []);

  const loadScheduledBlips = async () => {
    try {
      setIsLoading(true);
      const scheduledBlips = await getScheduledBlips();
      logger.log('📅 Loaded scheduled blips:', scheduledBlips);
      setBlips(scheduledBlips);
    } catch (error: any) {
      logger.error('❌ Error loading scheduled blips:', error);
      logger.error('Error details:', error.message, error.code, error.details);

      // If the RPC function doesn't exist, show a helpful message
      if (error.message?.includes('function') || error.code === '42883') {
        Alert.alert(
          'Feature Not Set Up',
          'The scheduled blips feature requires a database update. Please run the SQL migration in your Supabase dashboard.',
          [{ text: 'OK', onPress: () => router.back() }]
        );
      } else {
        Alert.alert('Error', `Failed to load scheduled blips: ${error.message || 'Unknown error'}`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleBlipPress = (blip: Blip) => {
    const options = [
      'Cancel',
      'Edit Schedule',
      'Change to Public',
      'Change to Friends Only',
      'Delete',
    ];

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          destructiveButtonIndex: 4,
          cancelButtonIndex: 0,
        },
        async (buttonIndex) => {
          switch (buttonIndex) {
            case 1:
              // Edit Schedule
              setEditingBlipId(blip.id);
              setSelectedDate(new Date(blip.scheduled_at || Date.now()));
              setShowDatePicker(true);
              break;
            case 2:
              // Change to Public
              await handleUpdatePrivacy(blip.id, true, false);
              break;
            case 3:
              // Change to Friends Only
              await handleUpdatePrivacy(blip.id, false, true);
              break;
            case 4:
              // Delete
              handleDelete(blip.id);
              break;
          }
        }
      );
    } else {
      Alert.alert(
        'Manage Blip',
        'Choose an option',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Edit Schedule',
            onPress: () => {
              setEditingBlipId(blip.id);
              setSelectedDate(new Date(blip.scheduled_at || Date.now()));
              setShowDatePicker(true);
            },
          },
          {
            text: 'Change to Public',
            onPress: () => handleUpdatePrivacy(blip.id, true, false),
          },
          {
            text: 'Change to Friends Only',
            onPress: () => handleUpdatePrivacy(blip.id, false, true),
          },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => handleDelete(blip.id),
          },
        ]
      );
    }
  };

  const handleUpdatePrivacy = async (blipId: string, isPublic: boolean, friendsOnly: boolean) => {
    try {
      await updateBlip(blipId, { is_public: isPublic, friends_only: friendsOnly });
      Alert.alert('Success', 'Blip privacy updated');
      loadScheduledBlips();
    } catch (error) {
      Alert.alert('Error', 'Failed to update blip privacy');
    }
  };

  const handleDateChange = async (event: any, newDate?: Date) => {
    setShowDatePicker(false);

    if (newDate && editingBlipId) {
      try {
        await updateBlip(editingBlipId, {
          scheduled_at: newDate.toISOString(),
        });
        Alert.alert('Success', 'Schedule updated');
        loadScheduledBlips();
      } catch (error) {
        Alert.alert('Error', 'Failed to update schedule');
      }
    }

    setEditingBlipId(null);
  };

  const handleDelete = (blipId: string) => {
    Alert.alert(
      'Delete Blip',
      'Are you sure you want to delete this scheduled blip?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteBlip(blipId);
              Alert.alert('Success', 'Blip deleted');
              loadScheduledBlips();
            } catch (error) {
              Alert.alert('Error', 'Failed to delete blip');
            }
          },
        },
      ]
    );
  };

  const formatScheduledTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) {
      return `In ${diffDays} day${diffDays > 1 ? 's' : ''}`;
    } else if (diffHours > 0) {
      return `In ${diffHours} hour${diffHours > 1 ? 's' : ''}`;
    } else {
      const diffMins = Math.floor(diffMs / (1000 * 60));
      return diffMins > 0 ? `In ${diffMins} min${diffMins > 1 ? 's' : ''}` : 'Soon';
    }
  };

  const renderBlip = ({ item }: { item: Blip }) => (
    <TouchableOpacity style={styles.blipCard} onPress={() => handleBlipPress(item)}>
      <Image
        source={{ uri: item.thumbnail_url || item.video_url }}
        style={styles.thumbnail}
        resizeMode="cover"
      />
      <View style={styles.blipInfo}>
        <Text style={styles.scheduledTime}>{formatScheduledTime(item.scheduled_at!)}</Text>
        <Text style={styles.privacyTag}>
          {item.visibility === 'public' ? '🌍 Public' : item.visibility === 'friends_only' ? '👥 Friends' : '🔒 Private'}
        </Text>
        <View style={styles.dateSection}>
          <Text style={styles.dateLabel}>Posts:</Text>
          <Text style={styles.fullDate}>
            {new Date(item.scheduled_at!).toLocaleString()}
          </Text>
        </View>
        {item.delete_at && (
          <View style={styles.dateSection}>
            <Text style={styles.dateLabel}>Deletes:</Text>
            <Text style={styles.deleteDate}>
              {new Date(item.delete_at).toLocaleString()}
            </Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Scheduled Blips</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Content */}
      {isLoading ? (
        <ActivityIndicator style={styles.loader} size="large" color="#FF6B9D" />
      ) : blips.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>📅</Text>
          <Text style={styles.emptyText}>No scheduled blips</Text>
          <Text style={styles.emptySubtext}>
            Schedule blips to post them automatically later
          </Text>
        </View>
      ) : (
        <FlatList
          data={blips}
          renderItem={renderBlip}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
        />
      )}

      {/* Date Picker */}
      {showDatePicker && (
        <DateTimePicker
          value={selectedDate}
          mode="datetime"
          display="default"
          onChange={handleDateChange}
          minimumDate={new Date()}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backIcon: {
    fontSize: 24,
    color: '#333',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  placeholder: {
    width: 40,
  },
  loader: {
    marginTop: 40,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  emptyIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
  },
  list: {
    padding: 16,
  },
  blipCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 12,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  thumbnail: {
    width: 100,
    height: 100,
  },
  blipInfo: {
    flex: 1,
    padding: 12,
    justifyContent: 'center',
  },
  scheduledTime: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FF6B9D',
    marginBottom: 4,
  },
  privacyTag: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  fullDate: {
    fontSize: 12,
    color: '#666',
  },
  dateSection: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  dateLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginRight: 6,
  },
  deleteDate: {
    fontSize: 12,
    color: '#FF6B9D',
  },
});
