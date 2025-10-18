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
  const [currentIsDaytime, setCurrentIsDaytime] = useState(isDaytime());

  // Calculate if UI should be in dark mode
  const isDarkMode = React.useMemo(() => {
    if (mapStyle === 'auto') {
      return !currentIsDaytime; // Dark mode at night
    }
    return mapStyle === 'dark' || mapStyle === 'custom' || mapStyle === 'retro';
  }, [mapStyle, currentIsDaytime]);

  // Auto mode: Check time periodically to update map style
  useEffect(() => {
    if (mapStyle !== 'auto') {
      return;
    }

    // Set up interval to check every minute
    const interval = setInterval(() => {
      const newIsDaytime = isDaytime();
      setCurrentIsDaytime(newIsDaytime);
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
