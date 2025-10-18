import React from 'react';
import { View, TextInput, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  isDarkMode?: boolean;
}

export default function SearchBar({ value, onChangeText, placeholder = 'Search by City', isDarkMode = false }: SearchBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { top: insets.top + (Platform.OS === 'android' ? 10 : 5) }]}>
      <View style={[
        styles.searchContainer,
        isDarkMode && {
          backgroundColor: '#2A2A2A',
        }
      ]}>
        <Ionicons
          name="location-outline"
          size={20}
          color={isDarkMode ? '#B0B0B0' : '#999'}
          style={styles.icon}
        />
        <TextInput
          style={[styles.input, isDarkMode && { color: '#FFFFFF' }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={isDarkMode ? '#888' : '#999'}
          autoCapitalize="words"
          autoCorrect={false}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    // top is set dynamically using safe area insets
    left: 16,
    right: 172, // Leave space for MapHeader icons (3 icons + padding)
    backgroundColor: 'transparent',
    zIndex: 100,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  icon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: '#000',
  },
});
