import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { useTheme } from '@/hooks/useTheme';

export interface ErrorStateProps {
  title?: string;
  description: string;
  requestId?: string | null;
  retryLabel?: string;
  onRetry?: () => void;
  style?: ViewStyle;
}

export function ErrorState({
  title = 'Unable to Load Data',
  description,
  requestId,
  retryLabel = 'Try Again',
  onRetry,
  style,
}: ErrorStateProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      accessible
      accessibilityRole="alert"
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
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: theme.colors.dangerBg,
            marginBottom: theme.spacing.base,
          },
        ]}
      >
        <AlertTriangle size={26} color={theme.colors.danger} />
      </View>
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
      {requestId ? (
        <Text
          style={[
            theme.typography.caption,
            styles.requestId,
            { color: theme.colors.textMuted },
          ]}
        >
          Reference ID: {requestId}
        </Text>
      ) : null}
      {onRetry ? (
        <View style={styles.actionWrapper}>
          <AppButton
            title={retryLabel}
            variant="primary"
            onPress={onRetry}
            accessibilityLabel={retryLabel}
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
  requestId: {
    marginTop: 8,
  },
  actionWrapper: {
    marginTop: 20,
  },
});
