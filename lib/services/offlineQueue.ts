/**
 * Offline Queue Service
 *
 * Manages offline operations and syncs them when connection is restored.
 * Provides offline-first functionality for creating blips, likes, and other operations.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../utils/logger';
import NetInfo from '@react-native-community/netinfo';

const QUEUE_KEY = '@blipss_offline_queue';
const MAX_RETRIES = 3;
const RETRY_DELAY = 2000; // 2 seconds

export interface QueuedOperation {
  id: string;
  type: 'CREATE_BLIP' | 'DELETE_BLIP' | 'TOGGLE_LIKE' | 'CREATE_MESSAGE' | 'UPDATE_PROFILE';
  data: any;
  timestamp: number;
  retries: number;
  error?: string;
}

class OfflineQueueService {
  private queue: QueuedOperation[] = [];
  private isProcessing = false;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.initializeQueue();
    this.setupNetworkListener();
  }

  /**
   * Initialize queue from AsyncStorage
   */
  private async initializeQueue() {
    try {
      const queueData = await AsyncStorage.getItem(QUEUE_KEY);
      if (queueData) {
        this.queue = JSON.parse(queueData);
        logger.log(`Offline queue initialized with ${this.queue.length} operations`);
      }
    } catch (error) {
      logger.error('Error initializing offline queue:', error);
    }
  }

  /**
   * Setup network state listener to auto-sync when online
   */
  private setupNetworkListener() {
    NetInfo.addEventListener((state) => {
      if (state.isConnected && !this.isProcessing) {
        logger.log('Network connected, processing offline queue');
        this.processQueue();
      }
    });
  }

  /**
   * Add operation to queue
   */
  async addToQueue(operation: Omit<QueuedOperation, 'id' | 'timestamp' | 'retries'>): Promise<string> {
    const queuedOp: QueuedOperation = {
      ...operation,
      id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      timestamp: Date.now(),
      retries: 0,
    };

    this.queue.push(queuedOp);
    await this.saveQueue();
    this.notifyListeners();

    logger.log(`Added operation to offline queue: ${queuedOp.type}`);

    // Try to process immediately if online
    const netInfo = await NetInfo.fetch();
    if (netInfo.isConnected) {
      this.processQueue();
    }

    return queuedOp.id;
  }

  /**
   * Process all queued operations
   */
  async processQueue(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0) {
      return;
    }

    this.isProcessing = true;
    logger.log(`Processing ${this.queue.length} queued operations`);

    const operations = [...this.queue];

    for (const operation of operations) {
      try {
        await this.processOperation(operation);

        // Remove from queue on success
        this.queue = this.queue.filter((op) => op.id !== operation.id);
        await this.saveQueue();
        this.notifyListeners();
      } catch (error) {
        logger.error(`Error processing operation ${operation.id}:`, error);

        // Increment retry count
        const queuedOp = this.queue.find((op) => op.id === operation.id);
        if (queuedOp) {
          queuedOp.retries++;
          queuedOp.error = error instanceof Error ? error.message : 'Unknown error';

          // Remove if max retries reached
          if (queuedOp.retries >= MAX_RETRIES) {
            logger.error(`Max retries reached for operation ${operation.id}, removing from queue`);
            this.queue = this.queue.filter((op) => op.id !== operation.id);
          }

          await this.saveQueue();
          this.notifyListeners();
        }

        // Wait before processing next operation
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY));
      }
    }

    this.isProcessing = false;
    logger.log('Offline queue processing complete');
  }

  /**
   * Process a single operation based on type
   */
  private async processOperation(operation: QueuedOperation): Promise<void> {
    switch (operation.type) {
      case 'CREATE_BLIP':
        await this.processCreateBlip(operation.data);
        break;
      case 'DELETE_BLIP':
        await this.processDeleteBlip(operation.data);
        break;
      case 'TOGGLE_LIKE':
        await this.processToggleLike(operation.data);
        break;
      case 'CREATE_MESSAGE':
        await this.processCreateMessage(operation.data);
        break;
      case 'UPDATE_PROFILE':
        await this.processUpdateProfile(operation.data);
        break;
      default:
        logger.warn(`Unknown operation type: ${operation.type}`);
    }
  }

  /**
   * Process queued blip creation
   */
  private async processCreateBlip(data: any): Promise<void> {
    const { createBlip } = await import('./blips');
    await createBlip({
      video_url: data.videoUrl,
      latitude: data.latitude,
      longitude: data.longitude,
      title: data.title,
      description: data.description,
      thumbnail_url: data.thumbnailUrl,
      visibility: data.isPublic ? 'public' : 'friends_only',
      scheduled_at: data.scheduledFor,
    });
  }

  /**
   * Process queued blip deletion
   */
  private async processDeleteBlip(data: any): Promise<void> {
    const { deleteBlip } = await import('./blips');
    await deleteBlip(data.blipId);
  }

  /**
   * Process queued like toggle
   */
  private async processToggleLike(data: any): Promise<void> {
    const { toggleLike } = await import('./blips');
    await toggleLike(data.blipId);
  }

  /**
   * Process queued message creation
   */
  private async processCreateMessage(data: any): Promise<void> {
    const { sendMessage } = await import('./messages');
    await sendMessage(data.conversationId, data.senderId, data.content);
  }

  /**
   * Process queued profile update
   */
  private async processUpdateProfile(data: any): Promise<void> {
    // Import profile update function when implemented
    logger.log('Profile update queued:', data);
  }

  /**
   * Save queue to AsyncStorage
   */
  private async saveQueue(): Promise<void> {
    try {
      await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(this.queue));
    } catch (error) {
      logger.error('Error saving offline queue:', error);
    }
  }

  /**
   * Get current queue
   */
  getQueue(): QueuedOperation[] {
    return [...this.queue];
  }

  /**
   * Get queue count
   */
  getQueueCount(): number {
    return this.queue.length;
  }

  /**
   * Clear entire queue
   */
  async clearQueue(): Promise<void> {
    this.queue = [];
    await this.saveQueue();
    this.notifyListeners();
    logger.log('Offline queue cleared');
  }

  /**
   * Remove specific operation from queue
   */
  async removeOperation(operationId: string): Promise<void> {
    this.queue = this.queue.filter((op) => op.id !== operationId);
    await this.saveQueue();
    this.notifyListeners();
  }

  /**
   * Subscribe to queue changes
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Notify all listeners of queue changes
   */
  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Check if currently processing
   */
  isCurrentlyProcessing(): boolean {
    return this.isProcessing;
  }
}

// Export singleton instance
export const offlineQueue = new OfflineQueueService();
