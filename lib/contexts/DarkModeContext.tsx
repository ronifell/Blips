import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { MapStyleType, isDaytime } from '../mapStyles';

interface DarkModeContextType {
  mapStyle: MapStyleType;
  setMapStyle: (style: MapStyleType) => void;
  isDarkMode: boolean;
}

const DarkModeContext = createContext<DarkModeContextType | undefined>(undefined);

export function DarkModeProvider({ children }: { children: ReactNode }) {
  const [mapStyle, setMapStyle] = useState<MapStyleType>('auto');

  // Calculate if UI should be in dark mode
  const isDarkMode = React.useMemo(() => {
    if (mapStyle === 'auto') {
      return !isDaytime(); // Dark mode at night
    }
    return mapStyle === 'dark' || mapStyle === 'custom' || mapStyle === 'retro';
  }, [mapStyle]);

  // Auto mode: Check time periodically to update map style
  useEffect(() => {
    if (mapStyle !== 'auto') {
      return;
    }

    let lastIsDaytime = isDaytime();

    // Set up interval to check every minute
    const interval = setInterval(() => {
      const currentIsDaytime = isDaytime();
      if (currentIsDaytime !== lastIsDaytime) {
        lastIsDaytime = currentIsDaytime;
        // Force a re-render by setting the map style again
        setMapStyle('auto');
      }
    }, 60000); // Check every minute

    return () => clearInterval(interval);
  }, [mapStyle]);

  return (
    <DarkModeContext.Provider value={{ mapStyle, setMapStyle, isDarkMode }}>
      {children}
    </DarkModeContext.Provider>
  );
}

export function useDarkMode() {
  const context = useContext(DarkModeContext);
  if (context === undefined) {
    throw new Error('useDarkMode must be used within a DarkModeProvider');
  }
  return context;
}
