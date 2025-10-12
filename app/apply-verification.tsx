import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { useAuth } from '../lib/contexts/AuthContext';
import {
  getUserVerificationApplication,
  submitVerificationApplication,
  cancelVerificationApplication,
  SocialLink,
} from '../lib/services/verification';
import { supabase } from '../lib/supabase';
import { logger } from '@/lib/utils/logger';

export default function ApplyVerificationScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const [realName, setRealName] = useState('');
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>([{ platform: '', url: '', follower_count: 0 }]);
  const [idFrontUri, setIdFrontUri] = useState<string | null>(null);
  const [idBackUri, setIdBackUri] = useState<string | null>(null);
  const [certificationAccepted, setCertificationAccepted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [existingApplication, setExistingApplication] = useState<any>(null);

  useEffect(() => {
    loadExistingApplication();
  }, []);

  const loadExistingApplication = async () => {
    try {
      setIsLoading(true);
      const application = await getUserVerificationApplication();
      setExistingApplication(application);
    } catch (error) {
      logger.error('Error loading existing application:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePickImage = async (side: 'front' | 'back') => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'We need access to your photos to upload your ID.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled) {
      if (side === 'front') {
        setIdFrontUri(result.assets[0].uri);
      } else {
        setIdBackUri(result.assets[0].uri);
      }
    }
  };

  const uploadIDImage = async (uri: string, side: 'front' | 'back'): Promise<string> => {
    const MAX_RETRIES = 3;
    const RETRY_DELAY = 1000;

    try {
      logger.log(`Uploading ID ${side}:`, uri);

      // Create file path
      const fileExt = uri.split('.').pop() || 'jpg';
      const fileName = `${user?.id}_id_${side}_${Date.now()}.${fileExt}`;
      const filePath = `verification-ids/${fileName}`;

      // Read file as base64
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: 'base64',
      });

      logger.log('Image read as base64, length:', base64.length);

      // Decode base64 to arraybuffer
      const arrayBuffer = decode(base64);
      logger.log('ArrayBuffer size:', arrayBuffer.byteLength);

      // Upload with retries
      let lastError: Error | null = null;
      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
          logger.log(`Upload attempt ${attempt}/${MAX_RETRIES} for ID ${side}`);

          // Upload to Supabase storage
          const { data, error: uploadError } = await supabase.storage
            .from('blip-videos')
            .upload(filePath, arrayBuffer, {
              contentType: `image/${fileExt}`,
              upsert: true,
            });

          if (uploadError) {
            throw new Error(`Upload failed: ${uploadError.message}`);
          }

          logger.log('ID image uploaded successfully:', data);

          // Get public URL
          const { data: urlData } = supabase.storage
            .from('blip-videos')
            .getPublicUrl(filePath);

          return urlData.publicUrl;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error('Unknown upload error');
          logger.error(`Attempt ${attempt} failed:`, lastError.message);

          if (attempt < MAX_RETRIES) {
            const delay = RETRY_DELAY * attempt;
            logger.log(`Retrying in ${delay}ms...`);
            await new Promise(resolve => setTimeout(resolve, delay));
          }
        }
      }

      throw lastError || new Error(`Failed to upload ID ${side} after ${MAX_RETRIES} attempts`);
    } catch (error) {
      logger.error(`Error uploading ID ${side}:`, error);
      throw error;
    }
  };

  const handleAddSocialLink = () => {
    setSocialLinks([...socialLinks, { platform: '', url: '', follower_count: 0 }]);
  };

  const handleRemoveSocialLink = (index: number) => {
    setSocialLinks(socialLinks.filter((_, i) => i !== index));
  };

  const handleUpdateSocialLink = (index: number, field: keyof SocialLink, value: string | number) => {
    const updated = [...socialLinks];
    updated[index] = { ...updated[index], [field]: value };
    setSocialLinks(updated);
  };

  const handleSubmit = async () => {
    // Validation
    if (!realName.trim()) {
      Alert.alert('Error', 'Please enter your real name.');
      return;
    }

    // Filter out empty social links
    const validSocialLinks = socialLinks.filter(link => link.platform && link.url);

    if (validSocialLinks.length === 0) {
      Alert.alert('Error', 'Please add at least one social media link.');
      return;
    }

    if (!idFrontUri || !idBackUri) {
      Alert.alert('Error', 'Please upload both sides of your ID.');
      return;
    }

    if (!certificationAccepted || !termsAccepted) {
      Alert.alert('Error', 'Please accept both certifications to proceed.');
      return;
    }

    try {
      setIsSubmitting(true);

      // Upload ID images
      const idFrontUrl = await uploadIDImage(idFrontUri, 'front');
      const idBackUrl = await uploadIDImage(idBackUri, 'back');

      // Submit application
      await submitVerificationApplication(
        realName,
        validSocialLinks,
        idFrontUrl,
        idBackUrl
      );

      Alert.alert(
        'Application Submitted',
        'Your verification application has been submitted successfully. We will review it and get back to you soon.',
        [
          {
            text: 'OK',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (error: any) {
      logger.error('Error submitting application:', error);
      Alert.alert('Error', error.message || 'Failed to submit application. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelApplication = async () => {
    Alert.alert(
      'Cancel Application',
      'Are you sure you want to cancel your verification application?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes',
          style: 'destructive',
          onPress: async () => {
            const success = await cancelVerificationApplication();
            if (success) {
              Alert.alert('Success', 'Your application has been canceled.');
              router.back();
            } else {
              Alert.alert('Error', 'Failed to cancel application. Please try again.');
            }
          },
        },
      ]
    );
  };

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Get Verified</Text>
          <View style={styles.placeholder} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
        </View>
      </View>
    );
  }

  // Show existing application status
  if (existingApplication) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Verification Status</Text>
          <View style={styles.placeholder} />
        </View>

        <ScrollView style={styles.content} contentContainerStyle={styles.statusContainer}>
          <Text style={styles.statusIcon}>
            {existingApplication.status === 'pending' ? '⏳' :
             existingApplication.status === 'approved' ? '✅' : '❌'}
          </Text>
          <Text style={styles.statusTitle}>
            {existingApplication.status === 'pending' ? 'Application Pending' :
             existingApplication.status === 'approved' ? 'Verified!' : 'Application Rejected'}
          </Text>
          <Text style={styles.statusDescription}>
            {existingApplication.status === 'pending'
              ? 'Your verification application is under review. We will notify you once it has been processed.'
              : existingApplication.status === 'approved'
              ? 'Congratulations! Your account is now verified with a blue checkmark.'
              : `Your application was rejected. Reason: ${existingApplication.rejection_reason || 'Not specified'}`}
          </Text>

          {existingApplication.status === 'pending' && (
            <TouchableOpacity
              style={[styles.submitButton, styles.cancelButton]}
              onPress={handleCancelApplication}
            >
              <Text style={styles.cancelButtonText}>Cancel Application</Text>
            </TouchableOpacity>
          )}

          {existingApplication.status === 'rejected' && (
            <TouchableOpacity
              style={styles.submitButton}
              onPress={() => {
                setExistingApplication(null);
                loadExistingApplication();
              }}
            >
              <Text style={styles.submitButtonText}>Apply Again</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Apply for Verification</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.form}>
        <Text style={styles.sectionTitle}>Real Name</Text>
        <TextInput
          style={styles.input}
          placeholder="Enter your full legal name"
          placeholderTextColor="#999"
          value={realName}
          onChangeText={setRealName}
        />

        <Text style={styles.sectionTitle}>Social Media Links</Text>
        <Text style={styles.helperText}>
          Add your social media profiles to verify your public figure status
        </Text>

        {socialLinks.map((link, index) => (
          <View key={index} style={styles.socialLinkContainer}>
            <TextInput
              style={[styles.input, styles.socialInput]}
              placeholder="Platform (e.g., Instagram, Twitter)"
              placeholderTextColor="#999"
              value={link.platform}
              onChangeText={(text) => handleUpdateSocialLink(index, 'platform', text)}
            />
            <TextInput
              style={[styles.input, styles.socialInput]}
              placeholder="Profile URL"
              placeholderTextColor="#999"
              value={link.url}
              onChangeText={(text) => handleUpdateSocialLink(index, 'url', text)}
              autoCapitalize="none"
            />
            {socialLinks.length > 1 && (
              <TouchableOpacity
                style={styles.removeLinkButton}
                onPress={() => handleRemoveSocialLink(index)}
              >
                <Text style={styles.removeLinkText}>Remove</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}

        <TouchableOpacity style={styles.addLinkButton} onPress={handleAddSocialLink}>
          <Text style={styles.addLinkText}>+ Add Another Link</Text>
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Upload ID</Text>
        <Text style={styles.helperText}>
          Upload a clear photo of the front and back of your government-issued ID
        </Text>

        <View style={styles.idUploadContainer}>
          <TouchableOpacity
            style={styles.idUploadButton}
            onPress={() => handlePickImage('front')}
          >
            {idFrontUri ? (
              <Image source={{ uri: idFrontUri }} style={styles.idPreview} />
            ) : (
              <>
                <Text style={styles.idUploadIcon}>📄</Text>
                <Text style={styles.idUploadText}>Upload ID Front</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.idUploadButton}
            onPress={() => handlePickImage('back')}
          >
            {idBackUri ? (
              <Image source={{ uri: idBackUri }} style={styles.idPreview} />
            ) : (
              <>
                <Text style={styles.idUploadIcon}>📄</Text>
                <Text style={styles.idUploadText}>Upload ID Back</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.checkbox}
          onPress={() => setCertificationAccepted(!certificationAccepted)}
        >
          <View style={[styles.checkboxBox, certificationAccepted && styles.checkboxBoxChecked]}>
            {certificationAccepted && <Text style={styles.checkboxCheck}>✓</Text>}
          </View>
          <Text style={styles.checkboxText}>
            I certify that the information provided is accurate and truthful
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.checkbox}
          onPress={() => setTermsAccepted(!termsAccepted)}
        >
          <View style={[styles.checkboxBox, termsAccepted && styles.checkboxBoxChecked]}>
            {termsAccepted && <Text style={styles.checkboxCheck}>✓</Text>}
          </View>
          <Text style={styles.checkboxText}>
            I agree to the verified user terms and conditions
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.submitButtonText}>Submit Application</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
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
    paddingTop: 50,
    paddingBottom: 12,
    backgroundColor: '#fff',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  backIcon: {
    fontSize: 24,
    color: '#333',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
  },
  form: {
    padding: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
    marginTop: 20,
  },
  helperText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    color: '#333',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  socialLinkContainer: {
    marginBottom: 16,
  },
  socialInput: {
    marginBottom: 8,
  },
  removeLinkButton: {
    alignSelf: 'flex-start',
  },
  removeLinkText: {
    color: '#FF6B9D',
    fontSize: 14,
    fontWeight: '600',
  },
  addLinkButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
  },
  addLinkText: {
    color: '#4A90E2',
    fontSize: 15,
    fontWeight: '600',
  },
  idUploadContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  idUploadButton: {
    flex: 1,
    aspectRatio: 1.5,
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  idUploadIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  idUploadText: {
    fontSize: 13,
    color: '#666',
    fontWeight: '500',
  },
  idPreview: {
    width: '100%',
    height: '100%',
    borderRadius: 6,
  },
  checkbox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  checkboxBox: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#999',
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: '#4A90E2',
    borderColor: '#4A90E2',
  },
  checkboxCheck: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  checkboxText: {
    flex: 1,
    fontSize: 14,
    color: '#333',
    lineHeight: 20,
  },
  submitButton: {
    backgroundColor: '#FF6B9D',
    borderRadius: 25,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 40,
  },
  submitButtonDisabled: {
    backgroundColor: '#FFB3CC',
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  cancelButton: {
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#FF6B9D',
  },
  cancelButtonText: {
    color: '#FF6B9D',
    fontSize: 16,
    fontWeight: 'bold',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusContainer: {
    flex: 1,
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusIcon: {
    fontSize: 64,
    marginBottom: 20,
  },
  statusTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
    textAlign: 'center',
  },
  statusDescription: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 30,
  },
});
