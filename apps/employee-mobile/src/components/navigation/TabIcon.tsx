import React from 'react';
import type { ColorValue } from 'react-native';
import {
  Bell,
  CalendarClock,
  ClipboardCheck,
  Home,
  User,
} from 'lucide-react-native';
import type { MainTabKey } from '@/types/navigation';

export interface TabIconProps {
  tab: MainTabKey;
  color: ColorValue;
  size?: number;
  focused: boolean;
}

export function TabIcon({
  tab,
  color,
  size = 22,
  focused,
}: TabIconProps): React.JSX.Element {
  const strokeWidth = focused ? 2.25 : 1.75;

  switch (tab) {
    case 'home':
      return <Home size={size} color={color} strokeWidth={strokeWidth} />;
    case 'tasks':
      return <ClipboardCheck size={size} color={color} strokeWidth={strokeWidth} />;
    case 'attendance':
      return <CalendarClock size={size} color={color} strokeWidth={strokeWidth} />;
    case 'alerts':
      return <Bell size={size} color={color} strokeWidth={strokeWidth} />;
    case 'profile':
      return <User size={size} color={color} strokeWidth={strokeWidth} />;
  }
}
