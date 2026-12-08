export type MainTabKey = 'home' | 'tasks' | 'attendance' | 'alerts' | 'profile';

export interface TabDefinition {
  key: MainTabKey;
  routeName: string;
  title: string;
  accessibilityLabel: string;
}

export const MAIN_TABS: readonly TabDefinition[] = [
  {
    key: 'home',
    routeName: 'index',
    title: 'Home',
    accessibilityLabel: 'Home tab',
  },
  {
    key: 'tasks',
    routeName: 'tasks',
    title: 'Tasks',
    accessibilityLabel: 'Tasks tab',
  },
  {
    key: 'attendance',
    routeName: 'attendance',
    title: 'Attendance',
    accessibilityLabel: 'Attendance tab',
  },
  {
    key: 'alerts',
    routeName: 'alerts',
    title: 'Alerts',
    accessibilityLabel: 'Alerts tab',
  },
  {
    key: 'profile',
    routeName: 'profile',
    title: 'Profile',
    accessibilityLabel: 'Profile tab',
  },
] as const;
