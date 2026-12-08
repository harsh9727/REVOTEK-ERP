export const layout = {
  screenHorizontalPadding: 16,
  screenVerticalPadding: 16,
  cardPadding: 16,
  touchTargetMinHeight: 44,
  tabBarBaseHeight: 58,
  tabIconSize: 22,
  maxContentWidth: 680,
} as const;

export type AppLayout = typeof layout;
