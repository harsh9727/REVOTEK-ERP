import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import type { StatusTone } from '@/types/common';

export interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

export function StatusBadge({
  label,
  tone = 'neutral',
  style,
  accessibilityLabel,
}: StatusBadgeProps): React.JSX.Element {
  const { theme } = useTheme();

  const toneStyles = (() => {
    switch (tone) {
      case 'primary':
        return { bg: theme.colors.primaryLight, text: theme.colors.primary };
      case 'success':
        return { bg: theme.colors.successBg, text: theme.colors.success };
      case 'warning':
        return { bg: theme.colors.warningBg, text: theme.colors.warning };
      case 'danger':
        return { bg: theme.colors.dangerBg, text: theme.colors.danger };
      case 'info':
        return { bg: theme.colors.infoBg, text: theme.colors.info };
      case 'neutral':
      default:
        return { bg: theme.colors.surfaceMuted, text: theme.colors.textSecondary };
    }
  })();

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.badge,
        {
          backgroundColor: toneStyles.bg,
          borderRadius: theme.radius.full,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.xs,
        },
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          theme.typography.caption,
          styles.labelText,
          { color: toneStyles.text },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    alignItems: 'center',
  },
  labelText: {
    fontWeight: '600',
  },
});
