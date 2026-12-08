import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/useTheme';

export interface AppLoaderProps {
  message?: string;
  fullScreen?: boolean;
  size?: 'small' | 'large';
  style?: ViewStyle;
}

export function AppLoader({
  message,
  fullScreen = false,
  size = 'large',
  style,
}: AppLoaderProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={message ?? 'Loading content'}
      style={[
        styles.container,
        fullScreen ? styles.fullScreen : styles.inline,
        style,
      ]}
    >
      <ActivityIndicator size={size} color={theme.colors.primary} />
      {message ? (
        <Text
          style={[
            theme.typography.bodyMedium,
            styles.message,
            { color: theme.colors.textSecondary },
          ]}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreen: {
    flex: 1,
    padding: 24,
  },
  inline: {
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  message: {
    marginTop: 12,
    textAlign: 'center',
  },
});
