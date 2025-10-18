import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import { Ionicons } from '@expo/vector-icons';
import { MapStyleType } from '../../lib/mapStyles';

interface MapStyleOption {
  type: MapStyleType;
  name: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const mapStyleOptions: MapStyleOption[] = [
  {
    type: 'auto',
    name: 'Auto',
    description: 'Light mode during day (6am-6pm), dark at night',
    icon: 'partly-sunny-outline',
  },
  {
    type: 'standard',
    name: 'Standard',
    description: 'Google Maps default light style',
    icon: 'sunny-outline',
  },
  {
    type: 'dark',
    name: 'Dark',
    description: 'Google Maps official dark mode',
    icon: 'moon-outline',
  },
  {
    type: 'custom',
    name: 'Custom Dark',
    description: 'Blipss custom dark theme with vibrant colors',
    icon: 'color-palette-outline',
  },
  {
    type: 'retro',
    name: 'Retro Wave',
    description: 'Synthwave-inspired purple and pink theme',
    icon: 'radio-outline',
  },
];

export default function AppearanceScreen() {
  const router = useRouter();
  const { isDarkMode, mapStyle, setMapStyle } = useDarkMode();

  const handleStyleChange = (style: MapStyleType) => {
    setMapStyle(style);
  };

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#FFFFFF' : '#333'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Appearance</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Info Section */}
        <View style={styles.section}>
          <View style={[styles.infoCard, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <View style={styles.infoIconContainer}>
              <Ionicons name="information-circle" size={24} color="#FF6B9D" />
            </View>
            <View style={styles.infoTextContainer}>
              <Text style={[styles.infoTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Theme & Map Style
              </Text>
              <Text style={[styles.infoText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                The app theme automatically adjusts based on your selected map style. Auto mode switches between light and dark themes based on time of day.
              </Text>
            </View>
          </View>
        </View>

        {/* Current Style Display */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>CURRENT THEME</Text>
          <View style={[styles.currentStyleCard, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            <View style={styles.currentStyleContent}>
              <View style={[styles.themeIndicator, { backgroundColor: isDarkMode ? '#4A4A6A' : '#FFE5EC' }]}>
                <Ionicons
                  name={isDarkMode ? 'moon' : 'sunny'}
                  size={32}
                  color={isDarkMode ? '#B19CD9' : '#FF6B9D'}
                />
              </View>
              <View style={styles.currentStyleText}>
                <Text style={[styles.currentThemeLabel, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                  Current Theme
                </Text>
                <Text style={[styles.currentThemeName, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                  {isDarkMode ? 'Dark Mode' : 'Light Mode'}
                </Text>
                <Text style={[styles.currentStyleSubtext, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                  Map Style: {mapStyleOptions.find(opt => opt.type === mapStyle)?.name}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Map Style Selection */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>MAP STYLE</Text>

          <View style={[styles.settingsGroup, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
            {mapStyleOptions.map((option, index) => (
              <React.Fragment key={option.type}>
                <TouchableOpacity
                  style={styles.styleOption}
                  onPress={() => handleStyleChange(option.type)}
                >
                  <View style={styles.styleOptionLeft}>
                    <View
                      style={[
                        styles.iconContainer,
                        { backgroundColor: isDarkMode ? '#3A3A3A' : '#F5F5F5' },
                      ]}
                    >
                      <Ionicons
                        name={option.icon}
                        size={22}
                        color={mapStyle === option.type ? '#FF6B9D' : isDarkMode ? '#FFFFFF' : '#333'}
                      />
                    </View>
                    <View style={styles.styleTextContainer}>
                      <Text
                        style={[
                          styles.styleTitle,
                          {
                            color: mapStyle === option.type
                              ? '#FF6B9D'
                              : isDarkMode
                              ? '#FFFFFF'
                              : '#333',
                          },
                        ]}
                      >
                        {option.name}
                      </Text>
                      <Text style={[styles.styleDescription, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                        {option.description}
                      </Text>
                    </View>
                  </View>
                  {mapStyle === option.type && (
                    <View style={styles.checkmarkContainer}>
                      <Ionicons name="checkmark-circle" size={24} color="#FF6B9D" />
                    </View>
                  )}
                </TouchableOpacity>
                {index < mapStyleOptions.length - 1 && (
                  <View style={[styles.separator, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />
                )}
              </React.Fragment>
            ))}
          </View>
        </View>

        {/* Auto Mode Info */}
        {mapStyle === 'auto' && (
          <View style={styles.section}>
            <View style={[styles.autoModeCard, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
              <View style={styles.autoModeHeader}>
                <Ionicons name="time-outline" size={20} color={isDarkMode ? '#A0A0A0' : '#666'} />
                <Text style={[styles.autoModeTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                  Auto Mode Schedule
                </Text>
              </View>
              <View style={styles.scheduleContainer}>
                <View style={styles.scheduleItem}>
                  <View style={styles.scheduleIconContainer}>
                    <Ionicons name="sunny" size={20} color="#FFB800" />
                  </View>
                  <View style={styles.scheduleTextContainer}>
                    <Text style={[styles.scheduleLabel, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                      Light Mode
                    </Text>
                    <Text style={[styles.scheduleTime, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                      6:00 AM - 6:00 PM
                    </Text>
                  </View>
                </View>
                <View style={[styles.scheduleDivider, { backgroundColor: isDarkMode ? '#3A3A3A' : '#E0E0E0' }]} />
                <View style={styles.scheduleItem}>
                  <View style={styles.scheduleIconContainer}>
                    <Ionicons name="moon" size={20} color="#B19CD9" />
                  </View>
                  <View style={styles.scheduleTextContainer}>
                    <Text style={[styles.scheduleLabel, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                      Dark Mode
                    </Text>
                    <Text style={[styles.scheduleTime, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                      6:00 PM - 6:00 AM
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    marginRight: 40,
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  section: {
    marginTop: 24,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    marginLeft: 4,
  },
  infoCard: {
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    gap: 12,
  },
  infoIconContainer: {
    paddingTop: 2,
  },
  infoTextContainer: {
    flex: 1,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  infoText: {
    fontSize: 14,
    lineHeight: 20,
  },
  currentStyleCard: {
    borderRadius: 12,
    padding: 20,
  },
  currentStyleContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  themeIndicator: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  currentStyleText: {
    flex: 1,
  },
  currentThemeLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  currentThemeName: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 4,
  },
  currentStyleSubtext: {
    fontSize: 14,
  },
  settingsGroup: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  styleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  styleOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  styleTextContainer: {
    marginLeft: 12,
    flex: 1,
  },
  styleTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  styleDescription: {
    fontSize: 13,
    lineHeight: 18,
  },
  checkmarkContainer: {
    marginLeft: 12,
  },
  separator: {
    height: 1,
    marginLeft: 72,
  },
  autoModeCard: {
    borderRadius: 12,
    padding: 16,
  },
  autoModeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  autoModeTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  scheduleContainer: {
    gap: 12,
  },
  scheduleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scheduleIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 107, 157, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scheduleTextContainer: {
    flex: 1,
  },
  scheduleLabel: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  scheduleTime: {
    fontSize: 14,
  },
  scheduleDivider: {
    height: 1,
    marginLeft: 52,
  },
});
