# Email Verification Setup Guide

## Current Status

The app already has email verification handling built into the signup flow:
- **Code Location**: `app/auth/login.tsx` (lines 168-200)
- **How it works**: After signup, checks if session exists. If not, shows "Check Your Email" message.

## Enable Email Verification in Supabase Dashboard

### Step 1: Enable Email Confirmations

1. Go to Supabase Dashboard: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/auth/providers
2. Click on "Email" provider
3. Find "Confirm email" toggle
4. Turn it **ON**
5. Click "Save"

### Step 2: Configure Email Templates

1. Go to: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/auth/templates
2. Click on "Confirm signup" template
3. Customize the email (optional):

```html
<h2>Confirm your signup</h2>

<p>Follow this link to confirm your account:</p>
<p><a href="{{ .ConfirmationURL }}">Confirm your email</a></p>
```

### Step 3: Configure URL Settings for Mobile App

Since this is a mobile app, you need to configure deep links:

1. Go to: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/auth/url-configuration
2. Set **Site URL** to: `exp://localhost:8081` (for development)
3. Add **Redirect URLs**:
   - Development: `exp://localhost:8081`
   - Production: Your custom URL scheme (e.g., `blipss://`)

### Step 4: Add Deep Link Handler (App Code)

The app needs to handle the confirmation link when users tap it from their email.

Create a new file: `app/_layout.tsx` additions or create `lib/hooks/useEmailConfirmation.ts`:

```typescript
import { useEffect } from 'react';
import * as Linking from 'expo-linking';
import { supabase } from '../supabase';
import { Alert } from 'react-native';

export function useEmailConfirmation() {
  useEffect(() => {
    // Handle deep links for email confirmation
    const handleUrl = async ({ url }: { url: string }) => {
      const { hostname, path, queryParams } = Linking.parse(url);

      // Handle Supabase email confirmation
      if (queryParams?.type === 'signup' && queryParams?.token_hash) {
        try {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: queryParams.token_hash,
            type: 'email',
          });

          if (error) {
            Alert.alert('Verification Failed', error.message);
          } else {
            Alert.alert('Success', 'Your email has been verified! You can now sign in.');
          }
        } catch (error: any) {
          Alert.alert('Error', error.message);
        }
      }
    };

    // Listen for incoming links
    const subscription = Linking.addEventListener('url', handleUrl);

    // Check if app was opened with a link
    Linking.getInitialURL().then((url) => {
      if (url) {
        handleUrl({ url });
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);
}
```

## How It Works After Setup

### User Signup Flow:

1. User enters email, password, and username
2. User clicks "Sign Up"
3. App calls `supabase.auth.signUp()`
4. **If email verification is enabled:**
   - No session is returned
   - Alert shows: "Check Your Email - We sent you a confirmation email..."
   - User is NOT logged in yet
   - User must check email and click confirmation link
5. **After email confirmation:**
   - User clicks link in email
   - Deep link opens app (if handler is set up)
   - User can now sign in with their credentials

### User Experience:

**Without email verification** (current):
- User signs up → immediately logged in → can use app

**With email verification** (after setup):
- User signs up → sees "check email" message → receives email → clicks link → confirmed → can sign in

## Testing Email Verification

### In Development:

1. Sign up with a real email address you can access
2. Check your inbox for the confirmation email
3. Click the confirmation link
4. Try to sign in - it should work

### Check Confirmation Status:

You can check if a user's email is confirmed in the database:

```sql
SELECT id, email, email_confirmed_at
FROM auth.users
ORDER BY created_at DESC
LIMIT 10;
```

- `email_confirmed_at` will be `NULL` if not confirmed
- `email_confirmed_at` will have a timestamp if confirmed

## Preventing Unverified Users from Using the App

If you want to block unverified users from accessing the app, add this check in your auth logic:

```typescript
// In app/auth/login.tsx handleSignIn function
const { data, error } = await supabase.auth.signInWithPassword({
  email: loginEmail,
  password: password,
});

if (data.user) {
  // Check if email is verified
  if (!data.user.email_confirmed_at) {
    Alert.alert(
      'Email Not Verified',
      'Please verify your email before signing in. Check your inbox for the confirmation link.',
      [
        {
          text: 'Resend Email',
          onPress: async () => {
            await supabase.auth.resend({
              type: 'signup',
              email: loginEmail,
            });
            Alert.alert('Email Sent', 'Check your inbox for the confirmation link.');
          },
        },
        { text: 'OK' },
      ]
    );
    await supabase.auth.signOut();
    return;
  }

  // Continue with normal login flow...
}
```

## Resend Confirmation Email

Add a "Resend Confirmation Email" button for users who didn't receive it:

```typescript
const resendConfirmationEmail = async () => {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
  });

  if (error) {
    Alert.alert('Error', error.message);
  } else {
    Alert.alert('Email Sent', 'Check your inbox for the confirmation link.');
  }
};
```

## Current Code Compatibility

The current `handleSignUp` function in `app/auth/login.tsx` is already compatible with email verification. It checks `data.session` to determine if verification is required:

```typescript
// Lines 168-200
if (data.session) {
  // Auto-login (no verification required)
  Alert.alert('Success!', 'Account created successfully!');
  router.replace('/tabs');
} else {
  // Verification required
  Alert.alert(
    'Check Your Email',
    'We sent you a confirmation email. Please click the link to verify your account, then sign in.'
  );
}
```

This means you can enable email verification in Supabase Dashboard right now, and the app will automatically show the correct message to users.

## Production Considerations

1. **Custom Domain**: Set up email sending from your own domain instead of Supabase's
2. **Email Templates**: Customize templates to match your brand
3. **Deep Links**: Set up custom URL scheme (e.g., `blipss://`) in production
4. **Rate Limiting**: Configure rate limits for signup emails
5. **Spam Protection**: Enable reCAPTCHA or similar protection

## Troubleshooting

**Users not receiving emails:**
- Check Supabase email logs: Dashboard > Logs > Filter by "auth"
- Verify email templates are configured
- Check spam/junk folders
- Ensure rate limits aren't blocking sends

**Confirmation links not working:**
- Verify redirect URLs are configured correctly
- Check deep link handler is set up in app
- Test with `exp://localhost:8081` in development

**Users can't sign in after confirming:**
- Check `email_confirmed_at` in database
- Ensure no ban or other restrictions
- Try resending confirmation email
