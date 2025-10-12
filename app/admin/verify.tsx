import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  TextInput,
  Alert,
  ActivityIndicator,
  Linking,
  Modal,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../lib/contexts/AuthContext';
import {
  getPendingVerificationApplications,
  approveVerificationApplication,
  rejectVerificationApplication,
  VerificationApplication,
} from '../../lib/services/verification';
import { logger } from '@/lib/utils/logger';
import { EmptyState } from '@/components/EmptyState';

export default function AdminVerifyScreen() {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const [applications, setApplications] = useState<VerificationApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedApp, setSelectedApp] = useState<VerificationApplication | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    // Redirect non-admins
    if (!isAdmin) {
      Alert.alert('Access Denied', 'You do not have permission to access this page.');
      router.back();
      return;
    }

    loadApplications();
  }, [isAdmin]);

  const loadApplications = async () => {
    try {
      setIsLoading(true);
      const apps = await getPendingVerificationApplications();
      setApplications(apps);
    } catch (error) {
      logger.error('Error loading applications:', error);
      Alert.alert('Error', 'Failed to load verification applications');
    } finally {
      setIsLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadApplications();
    setRefreshing(false);
  };

  const handleApprove = async (app: VerificationApplication) => {
    Alert.alert(
      'Approve Application',
      `Approve verification for @${app.user?.username}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          style: 'default',
          onPress: async () => {
            try {
              setIsProcessing(true);
              await approveVerificationApplication(app.id);
              Alert.alert('Success', 'Application approved successfully');
              setSelectedApp(null);
              await loadApplications();
            } catch (error) {
              logger.error('Error approving application:', error);
              Alert.alert('Error', 'Failed to approve application');
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  const handleReject = async (app: VerificationApplication) => {
    if (!rejectionReason.trim()) {
      Alert.alert('Missing Reason', 'Please provide a reason for rejection');
      return;
    }

    Alert.alert(
      'Reject Application',
      `Reject verification for @${app.user?.username}?\n\nReason: ${rejectionReason}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsProcessing(true);
              await rejectVerificationApplication(app.id, rejectionReason);
              Alert.alert('Success', 'Application rejected');
              setSelectedApp(null);
              setRejectionReason('');
              await loadApplications();
            } catch (error) {
              logger.error('Error rejecting application:', error);
              Alert.alert('Error', 'Failed to reject application');
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  const openUrl = (url: string) => {
    Linking.openURL(url).catch((err) => {
      logger.error('Error opening URL:', err);
      Alert.alert('Error', 'Failed to open link');
    });
  };

  if (!isAdmin) {
    return null;
  }

  if (isLoading && !refreshing) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Verification Review</Text>
          <View style={styles.placeholder} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={styles.loadingText}>Loading applications...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Verification Review</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B9D" />
        }
      >
        {/* Stats */}
        <View style={styles.statsCard}>
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{applications.length}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
        </View>

        {/* Applications List */}
        {applications.length === 0 ? (
          <EmptyState
            icon="✅"
            title="No Pending Applications"
            description="All verification applications have been reviewed"
            style={styles.emptyState}
          />
        ) : (
          applications.map((app) => (
            <TouchableOpacity
              key={app.id}
              style={styles.applicationCard}
              onPress={() => setSelectedApp(app)}
            >
              <View style={styles.applicationHeader}>
                <View style={styles.userInfo}>
                  {app.user?.avatar_url ? (
                    <Image source={{ uri: app.user.avatar_url }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarPlaceholder}>
                      <Text style={styles.avatarText}>
                        {app.user?.username?.charAt(0).toUpperCase() || '?'}
                      </Text>
                    </View>
                  )}
                  <View style={styles.userDetails}>
                    <Text style={styles.username}>@{app.user?.username}</Text>
                    <Text style={styles.realName}>{app.real_name}</Text>
                    <Text style={styles.email}>{app.user?.email}</Text>
                  </View>
                </View>
                <Text style={styles.chevron}>›</Text>
              </View>

              <View style={styles.applicationMeta}>
                <Text style={styles.metaText}>
                  {app.social_links.length} social link{app.social_links.length !== 1 ? 's' : ''}
                </Text>
                <Text style={styles.metaDot}> • </Text>
                <Text style={styles.metaText}>
                  {new Date(app.created_at).toLocaleDateString()}
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      {/* Application Detail Modal */}
      <Modal
        visible={selectedApp !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedApp(null)}
      >
        {selectedApp && (
          <View style={styles.modalContainer}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setSelectedApp(null)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Review Application</Text>
              <View style={styles.placeholder} />
            </View>

            <ScrollView style={styles.modalContent}>
              {/* User Info */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>User Information</Text>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Username:</Text>
                  <Text style={styles.detailValue}>@{selectedApp.user?.username}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Real Name:</Text>
                  <Text style={styles.detailValue}>{selectedApp.real_name}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Email:</Text>
                  <Text style={styles.detailValue}>{selectedApp.user?.email}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Applied:</Text>
                  <Text style={styles.detailValue}>
                    {new Date(selectedApp.created_at).toLocaleString()}
                  </Text>
                </View>
              </View>

              {/* Social Links */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Social Media Accounts</Text>
                {selectedApp.social_links.map((link, index) => (
                  <TouchableOpacity
                    key={index}
                    style={styles.socialLinkCard}
                    onPress={() => openUrl(link.url)}
                  >
                    <View style={styles.socialLinkInfo}>
                      <Text style={styles.socialPlatform}>{link.platform}</Text>
                      <Text style={styles.socialUrl} numberOfLines={1}>
                        {link.url}
                      </Text>
                      {link.follower_count !== undefined && link.follower_count > 0 && (
                        <Text style={styles.followerCount}>
                          {link.follower_count.toLocaleString()} followers
                        </Text>
                      )}
                    </View>
                    <Text style={styles.externalLink}>↗</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* ID Photos */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Identity Verification</Text>
                <View style={styles.idPhotosContainer}>
                  {selectedApp.id_front_url && (
                    <View style={styles.idPhotoCard}>
                      <Text style={styles.idPhotoLabel}>ID Front</Text>
                      <Image
                        source={{ uri: selectedApp.id_front_url }}
                        style={styles.idPhoto}
                        resizeMode="contain"
                      />
                    </View>
                  )}
                  {selectedApp.id_back_url && (
                    <View style={styles.idPhotoCard}>
                      <Text style={styles.idPhotoLabel}>ID Back</Text>
                      <Image
                        source={{ uri: selectedApp.id_back_url }}
                        style={styles.idPhoto}
                        resizeMode="contain"
                      />
                    </View>
                  )}
                </View>
              </View>

              {/* Rejection Reason Input */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Rejection Reason (if rejecting)</Text>
                <TextInput
                  style={styles.reasonInput}
                  placeholder="Enter reason for rejection..."
                  placeholderTextColor="#999"
                  value={rejectionReason}
                  onChangeText={setRejectionReason}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                />
              </View>

              {/* Action Buttons */}
              <View style={styles.actionButtons}>
                <TouchableOpacity
                  style={[styles.actionButton, styles.rejectButton]}
                  onPress={() => handleReject(selectedApp)}
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.actionButtonText}>Reject</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionButton, styles.approveButton]}
                  onPress={() => handleApprove(selectedApp)}
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.actionButtonText}>Approve</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        )}
      </Modal>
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
    borderBottomColor: '#F0F0F0',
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
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  statsCard: {
    backgroundColor: '#fff',
    margin: 16,
    padding: 20,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  statItem: {
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 32,
    fontWeight: '700',
    color: '#FF6B9D',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  applicationCard: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    borderRadius: 12,
  },
  applicationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  avatarPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  userDetails: {
    marginLeft: 12,
    flex: 1,
  },
  username: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  realName: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  email: {
    fontSize: 12,
    color: '#999',
  },
  chevron: {
    fontSize: 24,
    color: '#999',
  },
  applicationMeta: {
    flexDirection: 'row',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  metaText: {
    fontSize: 13,
    color: '#666',
  },
  metaDot: {
    fontSize: 13,
    color: '#999',
  },
  emptyState: {
    minHeight: 400,
  },
  // Modal Styles
  modalContainer: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  modalClose: {
    fontSize: 28,
    color: '#333',
    fontWeight: '300',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
  },
  modalContent: {
    flex: 1,
  },
  section: {
    backgroundColor: '#fff',
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  detailLabel: {
    fontSize: 14,
    color: '#666',
    width: 100,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 14,
    color: '#333',
    flex: 1,
  },
  socialLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F5F5F5',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  socialLinkInfo: {
    flex: 1,
  },
  socialPlatform: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  socialUrl: {
    fontSize: 13,
    color: '#1DA1F2',
    marginBottom: 4,
  },
  followerCount: {
    fontSize: 12,
    color: '#666',
  },
  externalLink: {
    fontSize: 20,
    color: '#666',
  },
  idPhotosContainer: {
    gap: 16,
  },
  idPhotoCard: {
    backgroundColor: '#F5F5F5',
    padding: 16,
    borderRadius: 12,
  },
  idPhotoLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginBottom: 12,
  },
  idPhoto: {
    width: '100%',
    height: 200,
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  reasonInput: {
    backgroundColor: '#F5F5F5',
    borderRadius: 12,
    padding: 16,
    fontSize: 14,
    color: '#333',
    minHeight: 100,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    padding: 20,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectButton: {
    backgroundColor: '#FF3B30',
  },
  approveButton: {
    backgroundColor: '#34C759',
  },
  actionButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
});
