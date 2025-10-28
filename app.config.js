export default ({ config }) => {
  // Get environment variables - fail fast if missing
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const googleMapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

  // Validate required environment variables
  const missingVars = [];
  if (!supabaseUrl) missingVars.push('EXPO_PUBLIC_SUPABASE_URL');
  if (!supabaseAnonKey) missingVars.push('EXPO_PUBLIC_SUPABASE_ANON_KEY');
  if (!googleMapsApiKey) missingVars.push('EXPO_PUBLIC_GOOGLE_MAPS_API_KEY');

  if (missingVars.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missingVars.join(', ')}\n` +
      'Please create a .env file with these variables or set them in EAS Secrets.\n' +
      'See .env.example for reference.'
    );
  }

  // Log what we're getting (for debugging builds)
  console.log('🔧 [app.config.js] Building with env vars:');
  console.log('  SUPABASE_URL:', `${supabaseUrl.substring(0, 30)}...`);
  console.log('  SUPABASE_ANON_KEY:', `${supabaseAnonKey.substring(0, 20)}...`);
  console.log('  GOOGLE_MAPS_API_KEY:', `${googleMapsApiKey.substring(0, 20)}...`);

  return {
    expo: {
      name: "Blipss",
      slug: "blipss",
      version: "1.0.0",
      orientation: "portrait",
      icon: "./assets/icon.png",
      userInterfaceStyle: "dark",
      jsEngine: "hermes",
      newArchEnabled: true,
      splash: {
        image: "./assets/splash-icon.png",
        resizeMode: "contain",
        backgroundColor: "#000000"
      },
      ios: {
        supportsTablet: true,
        bundleIdentifier: "com.blipss.app",
        buildNumber: "120",
        config: {
          googleMapsApiKey: googleMapsApiKey
        },
        infoPlist: {
          NSCameraUsageDescription: "Blipss needs camera access to record videos.",
          NSMicrophoneUsageDescription: "Blipss needs microphone access to record audio.",
          NSLocationWhenInUseUsageDescription: "Blipss uses your location to show nearby blips.",
          NSPhotoLibraryUsageDescription: "Blipss needs access to your photos to set your profile picture.",
          NSPhotoLibraryAddUsageDescription: "Blipss needs permission to save photos to your library.",
          NSUserNotificationAlertStyle: "alert",
          ITSAppUsesNonExemptEncryption: false
        }
      },
      android: {
        adaptiveIcon: {
          foregroundImage: "./assets/adaptive-icon.png",
          backgroundColor: "#000000"
        },
        package: "com.blipss.app",
        versionCode: 120,
        permissions: [
          "CAMERA",
          "RECORD_AUDIO",
          "ACCESS_COARSE_LOCATION",
          "ACCESS_FINE_LOCATION",
          "POST_NOTIFICATIONS",
          "android.permission.CAMERA",
          "android.permission.RECORD_AUDIO",
          "android.permission.ACCESS_COARSE_LOCATION",
          "android.permission.ACCESS_FINE_LOCATION",
          "android.permission.READ_MEDIA_IMAGES",
          "android.permission.READ_MEDIA_VIDEO"
        ],
        config: {
          googleMaps: {
            apiKey: googleMapsApiKey
          }
        },
        edgeToEdgeEnabled: true,
        predictiveBackGestureEnabled: false
      },
      web: {
        favicon: "./assets/favicon.png"
      },
      scheme: "blipss",
      plugins: [
        [
          "expo-router",
          {
            origin: "https://blipss.app/",
            asyncRoutes: "development"
          }
        ],
        [
          "expo-camera",
          {
            cameraPermission: "Blipss needs camera access to record videos.",
            microphonePermission: "Blipss needs microphone access to record audio.",
            recordAudioAndroid: true
          }
        ],
        [
          "expo-location",
          {
            locationWhenInUseUsageDescription: "Blipss uses your location to show nearby blips."
          }
        ],
        "expo-notifications"
      ],
      extra: {
        router: {},
        eas: {
          projectId: "67a1d326-8f61-441b-98b7-c9dae7774c5f"
        },
        supabaseUrl: supabaseUrl,
        supabaseAnonKey: supabaseAnonKey,
        googleMapsApiKey: googleMapsApiKey
      }
    }
  };
};
