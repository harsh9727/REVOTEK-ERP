import React, { type ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { useTheme } from '@/hooks/useTheme';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  style,
}: EmptyStateProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${description}`}
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
          paddingHorizontal: theme.spacing.xl,
          paddingVertical: theme.spacing.xxl,
        },
        style,
      ]}
    >
      {icon ? (
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: theme.colors.primaryLight,
              marginBottom: theme.spacing.base,
            },
          ]}
        >
          {icon}
        </View>
      ) : null}
      <Text
        style={[
          theme.typography.sectionHeading,
          styles.centeredText,
          { color: theme.colors.textPrimary },
        ]}
      >
        {title}
      </Text>
      <Text
        style={[
          theme.typography.body,
          styles.centeredText,
          styles.description,
          { color: theme.colors.textSecondary },
        ]}
      >
        {description}
      </Text>
      {actionLabel && onAction ? (
        <View style={styles.actionWrapper}>
          <AppButton
            title={actionLabel}
            variant="outline"
            onPress={onAction}
            accessibilityLabel={actionLabel}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centeredText: {
    textAlign: 'center',
  },
  description: {
    marginTop: 8,
    maxWidth: 320,
  },
  actionWrapper: {
    marginTop: 20,
  },
});
