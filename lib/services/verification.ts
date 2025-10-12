import { supabase } from '../supabase';
import { logger } from '../utils/logger';

export interface SocialLink {
  platform: string;
  url: string;
  follower_count?: number;
}

export interface VerificationApplication {
  id: string;
  user_id: string;
  real_name: string;
  social_links: SocialLink[];
  id_front_url?: string;
  id_back_url?: string;
  certification_accepted: boolean;
  terms_accepted: boolean;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
  updated_at: string;
  // Joined data
  user?: {
    username: string;
    avatar_url: string | null;
    email?: string;
  };
}

/**
 * Check if user already has a pending or approved application
 */
export async function getUserVerificationApplication(): Promise<VerificationApplication | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { data, error } = await supabase
      .from('verification_applications')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      logger.error('Error fetching verification application:', error);
      throw error;
    }

    return data as VerificationApplication | null;
  } catch (error) {
    logger.error('Error in getUserVerificationApplication:', error);
    return null;
  }
}

/**
 * Submit a verification application
 */
export async function submitVerificationApplication(
  realName: string,
  socialLinks: SocialLink[],
  idFrontUrl: string,
  idBackUrl: string
): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if user already has an application
    const existing = await getUserVerificationApplication();
    if (existing) {
      throw new Error('You already have a verification application. Please wait for it to be reviewed.');
    }

    const { error } = await supabase
      .from('verification_applications')
      .insert([
        {
          user_id: user.id,
          real_name: realName.trim(),
          social_links: socialLinks,
          id_front_url: idFrontUrl,
          id_back_url: idBackUrl,
          certification_accepted: true,
          terms_accepted: true,
          status: 'pending',
        },
      ]);

    if (error) {
      logger.error('Error submitting verification application:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in submitVerificationApplication:', error);
    throw error;
  }
}

/**
 * Cancel a pending verification application
 */
export async function cancelVerificationApplication(): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('verification_applications')
      .delete()
      .eq('user_id', user.id)
      .eq('status', 'pending');

    if (error) {
      logger.error('Error canceling verification application:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in cancelVerificationApplication:', error);
    return false;
  }
}

/**
 * Get all pending verification applications (admin only)
 */
export async function getPendingVerificationApplications(): Promise<VerificationApplication[]> {
  try {
    const { data, error } = await supabase
      .from('verification_applications')
      .select(`
        *,
        user:users!verification_applications_user_id_fkey (
          username,
          avatar_url,
          email
        )
      `)
      .eq('status', 'pending')
      .order('created_at', { ascending: true });

    if (error) {
      logger.error('Error fetching pending applications:', error);
      throw error;
    }

    return (data || []) as VerificationApplication[];
  } catch (error) {
    logger.error('Error in getPendingVerificationApplications:', error);
    return [];
  }
}

/**
 * Approve a verification application (admin only)
 */
export async function approveVerificationApplication(
  applicationId: string
): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('verification_applications')
      .update({
        status: 'approved',
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', applicationId);

    if (error) {
      logger.error('Error approving application:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in approveVerificationApplication:', error);
    throw error;
  }
}

/**
 * Reject a verification application (admin only)
 */
export async function rejectVerificationApplication(
  applicationId: string,
  reason: string
): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('verification_applications')
      .update({
        status: 'rejected',
        rejection_reason: reason.trim(),
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', applicationId);

    if (error) {
      logger.error('Error rejecting application:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in rejectVerificationApplication:', error);
    throw error;
  }
}

/**
 * Revoke verification status (admin only)
 */
export async function revokeVerification(userId: string): Promise<boolean> {
  try {
    // Update user's is_verified status
    const { error: userError } = await supabase
      .from('users')
      .update({ is_verified: false })
      .eq('id', userId);

    if (userError) {
      logger.error('Error updating user verification status:', userError);
      throw userError;
    }

    // Delete any approved verification application
    const { error: appError } = await supabase
      .from('verification_applications')
      .delete()
      .eq('user_id', userId)
      .eq('status', 'approved');

    if (appError) {
      logger.error('Error deleting verification application:', appError);
      throw appError;
    }

    return true;
  } catch (error) {
    logger.error('Error in revokeVerification:', error);
    throw error;
  }
}

/**
 * Check if current user is verified
 */
export async function isUserVerified(): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return false;
    }

    const { data, error } = await supabase
      .from('users')
      .select('is_verified')
      .eq('id', user.id)
      .single();

    if (error) {
      logger.error('Error checking verification status:', error);
      return false;
    }

    return data?.is_verified || false;
  } catch (error) {
    logger.error('Error in isUserVerified:', error);
    return false;
  }
}
