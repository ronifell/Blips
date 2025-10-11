import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { logger } from '../lib/utils/logger';

interface BanNotificationModalProps {
  visible: boolean;
  onDismiss?: () => void;
  userId: string;
  username?: string;
}

export default function BanNotificationModal({
  visible,
  onDismiss,
  userId,
  username,
}: BanNotificationModalProps) {
  const [showAppealForm, setShowAppealForm] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleContactUs = async () => {
    const email = 'support@blipss.com';
    const subject = 'Account Ban Inquiry';
    const body = `Hi Blipss Team,\n\nI am writing regarding my banned account.\n\nUsername: ${username || 'N/A'}\nUser ID: ${userId}\n\nPlease let me know how I can resolve this issue.\n\nThank you.`;

    const url = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Error', 'Unable to open email client');
      }
    } catch (error) {
      logger.error('Error opening email client:', error);
      Alert.alert('Error', 'Failed to open email client');
    }
  };

  const handleFileAppeal = () => {
    setShowAppealForm(true);
  };

  const handleSubmitAppeal = async () => {
    if (!appealReason.trim()) {
      Alert.alert('Required', 'Please provide a reason for your appeal');
      return;
    }

    setIsSubmitting(true);

    try {
      // Submit appeal as a special report type
      const { error } = await supabase
        .from('profile_reports')
        .insert({
          reported_user_id: userId,
          reported_by: userId, // Self-report for appeal
          reason: `APPEAL: ${appealReason}`,
          status: 'pending',
          report_type: 'appeal',
        });

      if (error) throw error;

      Alert.alert(
        'Appeal Submitted',
        'Your appeal has been submitted to our team. We will review it and get back to you via email within 24-48 hours.',
        [
          {
            text: 'OK',
            onPress: () => {
              setShowAppealForm(false);
              setAppealReason('');
            },
          },
        ]
      );
    } catch (error) {
      logger.error('Error submitting appeal:', error);
      Alert.alert('Error', 'Failed to submit appeal. Please try again or contact support.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
      if (onDismiss) {
        onDismiss();
      }
    } catch (error) {
      logger.error('Error signing out:', error);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        // Modal cannot be dismissed - user must sign out
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.icon}>🚫</Text>
            <Text style={styles.title}>Account Banned</Text>

            {!showAppealForm ? (
              <>
                <Text style={styles.message}>
                  You have been banned from using Blips. If you have any questions or would like to
                  file an appeal, please contact us.
                </Text>

                <View style={styles.buttonContainer}>
                  <TouchableOpacity style={styles.primaryButton} onPress={handleFileAppeal}>
                    <Text style={styles.primaryButtonText}>File an Appeal</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.secondaryButton} onPress={handleContactUs}>
                    <Text style={styles.secondaryButtonText}>Contact Us</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
                    <Text style={styles.signOutButtonText}>Sign Out</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.footer}>
                  All appeals are reviewed within 24-48 hours. You will be notified via email.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.appealTitle}>File an Appeal</Text>
                <Text style={styles.appealSubtitle}>
                  Please explain why you believe your ban should be reviewed:
                </Text>

                <TextInput
                  style={styles.textInput}
                  multiline
                  numberOfLines={6}
                  placeholder="Explain your situation..."
                  value={appealReason}
                  onChangeText={setAppealReason}
                  maxLength={1000}
                  textAlignVertical="top"
                />

                <Text style={styles.characterCount}>{appealReason.length}/1000 characters</Text>

                <View style={styles.buttonContainer}>
                  <TouchableOpacity
                    style={[styles.primaryButton, isSubmitting && styles.buttonDisabled]}
                    onPress={handleSubmitAppeal}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator color="#000" />
                    ) : (
                      <Text style={styles.primaryButtonText}>Submit Appeal</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryButton}
                    onPress={() => {
                      setShowAppealForm(false);
                      setAppealReason('');
                    }}
                    disabled={isSubmitting}
                  >
                    <Text style={styles.secondaryButtonText}>Back</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  container: {
    backgroundColor: '#1C1C1E',
    borderRadius: 20,
    width: '100%',
    maxWidth: 400,
    maxHeight: '80%',
  },
  scrollContent: {
    padding: 30,
    alignItems: 'center',
  },
  icon: {
    fontSize: 80,
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FF4444',
    marginBottom: 20,
    textAlign: 'center',
  },
  message: {
    fontSize: 16,
    color: '#E0E0E0',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 30,
  },
  appealTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFF',
    marginBottom: 10,
    textAlign: 'center',
  },
  appealSubtitle: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    marginBottom: 20,
  },
  textInput: {
    width: '100%',
    backgroundColor: '#2C2C2E',
    borderRadius: 12,
    padding: 15,
    color: '#FFF',
    fontSize: 16,
    minHeight: 150,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#3C3C3E',
  },
  characterCount: {
    alignSelf: 'flex-end',
    fontSize: 12,
    color: '#666',
    marginBottom: 20,
  },
  buttonContainer: {
    width: '100%',
    gap: 12,
  },
  primaryButton: {
    backgroundColor: '#FFD700',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
  },
  secondaryButton: {
    backgroundColor: '#2C2C2E',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFD700',
  },
  signOutButton: {
    backgroundColor: 'transparent',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  signOutButtonText: {
    fontSize: 14,
    color: '#999',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  footer: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    marginTop: 20,
    fontStyle: 'italic',
  },
});
