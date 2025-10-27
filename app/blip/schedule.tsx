import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import DateTimePicker from '@react-native-community/datetimepicker';
import { uploadVideo } from '../../lib/services/storage';
import { createBlip } from '../../lib/services/blips';
import { supabase } from '../../lib/supabase';
import * as Location from 'expo-location';
import { logger } from '@/lib/utils/logger';

export default function ScheduleScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const videoUri = params.videoUri as string;
  const recordingTime = parseInt(params.recordingTime as string);
  const visibility = params.visibility as 'public' | 'friends_only';
  const categoryId = params.categoryId as string | undefined;
  const recipientIds: string[] = params.recipientIds ? JSON.parse(params.recipientIds as string) : [];

  const [scheduledDate, setScheduledDate] = useState<Date | null>(null);
  const [deleteDate, setDeleteDate] = useState<Date | null>(null);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [showDeletePicker, setShowDeletePicker] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const handleScheduleBlip = async () => {
    if (!scheduledDate) {
      Alert.alert('Error', 'Please select when to activate this blip');
      return;
    }

    // Validate that scheduled date is in the future
    if (scheduledDate <= new Date()) {
      Alert.alert('Error', 'Scheduled time must be in the future');
      return;
    }

    // Validate that delete date is after scheduled date
    if (deleteDate && deleteDate <= scheduledDate) {
      Alert.alert('Error', 'Delete time must be after activation time');
      return;
    }

    setIsUploading(true);

    try {
      // Check if user is authenticated
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        Alert.alert('Authentication Required', 'Please sign in to upload blips.');
        setIsUploading(false);
        return;
      }

      // Request location permission
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required to schedule blips.');
        setIsUploading(false);
        return;
      }

      // Get current location
      const location = await Location.getCurrentPositionAsync({});

      // Upload video to Supabase Storage with compression and thumbnail generation
      const { videoUrl, thumbnailUrl, filePath } = await uploadVideo(videoUri, user.id);
      logger.log('File path:', filePath); // For future signed URL implementation

      // Save scheduled blip to database with recipient information
      // The createBlip function will automatically insert recipients into blip_recipients table
      // For personalized blips, use public visibility (recipients see it regardless of privacy setting)
      await createBlip({
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl,
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        duration: recordingTime,
        visibility: recipientIds.length > 0 ? 'public' : visibility,
        scheduled_at: scheduledDate.toISOString(),
        delete_at: deleteDate?.toISOString() || null,
        is_scheduled: true,
        category_id: categoryId,
        is_personalized: recipientIds.length > 0,
        recipient_ids: recipientIds.length > 0 ? recipientIds : undefined,
      });

      Alert.alert(
        'Blip Scheduled!',
        `Your blip will appear on ${scheduledDate.toLocaleDateString()} at ${scheduledDate.toLocaleTimeString()}`,
        [
          {
            text: 'OK',
            onPress: () => router.replace('/tabs'),
          },
        ]
      );
    } catch (error) {
      logger.error('Error scheduling blip:', error);
      Alert.alert('Error', 'Failed to schedule blip. Please try again.');
      setIsUploading(false);
    }
  };

  const formatDate = (date: Date | null) => {
    if (!date) return 'Not set';
    return `${date.toLocaleDateString()} at ${date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    })}`;
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Schedule Blip</Text>
        <View style={styles.placeholder} />
      </View>

      <View style={styles.content}>
        <View style={styles.infoCard}>
          <Text style={styles.infoIcon}>🕐</Text>
          <Text style={styles.infoTitle}>Schedule Your Blip</Text>
          <Text style={styles.infoText}>
            Set when this blip should appear on the map and optionally when it should auto-delete.
          </Text>
        </View>

        {/* Activation Time */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Activation Time *</Text>
          <Text style={styles.sectionSubtitle}>When should this blip appear?</Text>

          <TouchableOpacity
            style={styles.dateButton}
            onPress={() => setShowSchedulePicker(true)}
          >
            <Text style={styles.dateButtonIcon}>📅</Text>
            <View style={styles.dateButtonContent}>
              <Text style={styles.dateButtonLabel}>Activate on</Text>
              <Text style={styles.dateButtonValue}>{formatDate(scheduledDate)}</Text>
            </View>
          </TouchableOpacity>

          {showSchedulePicker && (
            <DateTimePicker
              value={scheduledDate || new Date()}
              mode="datetime"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(event, selectedDate) => {
                setShowSchedulePicker(Platform.OS === 'ios');
                if (selectedDate) {
                  setScheduledDate(selectedDate);
                }
              }}
              minimumDate={new Date()}
            />
          )}
        </View>

        {/* Auto-Delete Time */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Auto-Delete Time (Optional)</Text>
          <Text style={styles.sectionSubtitle}>When should this blip be removed?</Text>

          <TouchableOpacity
            style={styles.dateButton}
            onPress={() => setShowDeletePicker(true)}
            disabled={!scheduledDate}
          >
            <Text style={styles.dateButtonIcon}>🗑️</Text>
            <View style={styles.dateButtonContent}>
              <Text style={styles.dateButtonLabel}>Delete on</Text>
              <Text style={styles.dateButtonValue}>{formatDate(deleteDate)}</Text>
            </View>
          </TouchableOpacity>

          {deleteDate && (
            <TouchableOpacity
              style={styles.clearButton}
              onPress={() => setDeleteDate(null)}
            >
              <Text style={styles.clearButtonText}>Clear delete time</Text>
            </TouchableOpacity>
          )}

          {showDeletePicker && scheduledDate && (
            <DateTimePicker
              value={deleteDate || new Date(scheduledDate.getTime() + 86400000)} // Default to 1 day after activation
              mode="datetime"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(event, selectedDate) => {
                setShowDeletePicker(Platform.OS === 'ios');
                if (selectedDate) {
                  setDeleteDate(selectedDate);
                }
              }}
              minimumDate={scheduledDate}
            />
          )}
        </View>

        {/* Privacy Info */}
        <View style={styles.privacyInfo}>
          <Text style={styles.privacyLabel}>Visibility:</Text>
          <View style={styles.privacyBadge}>
            <Text style={styles.privacyBadgeText}>
              {visibility === 'public' ? '🌍 Public' : '👥 Friends Only'}
            </Text>
          </View>
        </View>

        {/* Schedule Button */}
        <TouchableOpacity
          style={[styles.scheduleButton, (!scheduledDate || isUploading) && styles.scheduleButtonDisabled]}
          onPress={handleScheduleBlip}
          disabled={!scheduledDate || isUploading}
        >
          {isUploading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.scheduleButtonIcon}>✓</Text>
              <Text style={styles.scheduleButtonText}>Schedule Blip</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => router.back()}
          disabled={isUploading}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backIcon: {
    fontSize: 24,
    color: '#fff',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
  },
  placeholder: {
    width: 40,
  },
  content: {
    padding: 20,
  },
  infoCard: {
    backgroundColor: '#1C1C1E',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    marginBottom: 32,
  },
  infoIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  infoTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 8,
  },
  infoText: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    lineHeight: 20,
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: '#999',
    marginBottom: 16,
  },
  dateButton: {
    backgroundColor: '#1C1C1E',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateButtonIcon: {
    fontSize: 32,
    marginRight: 16,
  },
  dateButtonContent: {
    flex: 1,
  },
  dateButtonLabel: {
    fontSize: 12,
    color: '#999',
    marginBottom: 4,
  },
  dateButtonValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  clearButton: {
    marginTop: 12,
    padding: 12,
    alignItems: 'center',
  },
  clearButtonText: {
    fontSize: 14,
    color: '#FF6B9D',
  },
  privacyInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 32,
  },
  privacyLabel: {
    fontSize: 14,
    color: '#999',
    marginRight: 12,
  },
  privacyBadge: {
    backgroundColor: '#1C1C1E',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  privacyBadgeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  scheduleButton: {
    backgroundColor: '#FFD700',
    borderRadius: 16,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  scheduleButtonDisabled: {
    backgroundColor: '#333',
    opacity: 0.5,
  },
  scheduleButtonIcon: {
    fontSize: 24,
    marginRight: 8,
  },
  scheduleButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#000',
  },
  cancelButton: {
    padding: 16,
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    color: '#999',
  },
});
