import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type FilterType = 'public' | 'followers' | 'friends' | 'myBlips' | 'filter';

interface FilterTabsProps {
  selectedFilter: FilterType;
  onFilterChange: (filter: FilterType) => void;
  isDarkMode?: boolean;
}

export default function FilterTabs({ selectedFilter, onFilterChange, isDarkMode = false }: FilterTabsProps) {
  const insets = useSafeAreaInsets();
  const filters: { key: FilterType; label: string }[] = [
    { key: 'public', label: 'Public' },
    { key: 'followers', label: 'Following' },
    { key: 'friends', label: 'Friends' },
    { key: 'myBlips', label: 'My Blips' },
    { key: 'filter', label: 'Filter' },
  ];

  return (
    <View style={[styles.container, { top: insets.top + (Platform.OS === 'android' ? 50 : 53) }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {filters.map((filter) => {
          const isSelected = selectedFilter === filter.key;
          const isFollowers = filter.key === 'followers';
          const isPublic = filter.key === 'public';
          const isFriends = filter.key === 'friends';
          const isMyBlips = filter.key === 'myBlips';
          const isFilter = filter.key === 'filter';
          const shouldUseGradient = isSelected && (isFollowers || isPublic || isFriends || isMyBlips);

          // Determine gradient colors based on filter type
          let gradientColors: [string, string] = ['#6FF7E8', '#1F7EA1']; // Default to followers
          if (isPublic) {
            gradientColors = ['#51C26F', '#F2E901'];
          } else if (isFriends) {
            gradientColors = ['#40C9FF', '#E81CFF'];
          } else if (isMyBlips) {
            gradientColors = ['#FF228C', '#FCAC76'];
          }

          return (
            <TouchableOpacity
              key={filter.key}
              style={[
                styles.tab,
                isDarkMode && !isSelected && { backgroundColor: '#2A2A2A' },
                isSelected && !shouldUseGradient && styles.tabSelected,
                shouldUseGradient && styles.tabGradient,
                isSelected && isFilter && styles.tabFilterSelected,
              ]}
              onPress={() => onFilterChange(filter.key)}
              activeOpacity={0.7}
            >
              {shouldUseGradient && (
                <LinearGradient
                  colors={gradientColors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.gradientContainer}
                />
              )}
              <Text
                style={[
                  styles.tabText,
                  isDarkMode && !isSelected && { color: '#FFFFFF' },
                  isSelected && styles.tabTextSelected,
                ]}
              >
                {filter.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    // top is set dynamically using safe area insets (53px below SearchBar)
    left: 0,
    right: 0,
    backgroundColor: 'transparent',
    paddingVertical: 8,
    paddingHorizontal: 10,
    zIndex: 99,
  },
  scrollContent: {
    gap: 8,
  },
  tab: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  tabSelected: {
    backgroundColor: '#2DD4BF', // Teal/turquoise color from design
  },
  tabFilterSelected: {
    backgroundColor: '#0864ED', // Blue color for Filter tab
  },
  tabGradient: {
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  gradientContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabText: {
    fontSize: Platform.OS === 'android' ? 12 : 13,
    fontWeight: '600',
    color: '#000',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  tabTextSelected: {
    color: '#fff',
  },
});
