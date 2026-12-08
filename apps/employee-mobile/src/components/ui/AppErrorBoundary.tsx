import React, { Component, useContext, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { ErrorState } from '@/components/ui/ErrorState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { lightColors } from '@/constants/colors';
import { radius, spacing } from '@/constants/spacing';
import { typography } from '@/constants/typography';
import { ThemeContext } from '@/theme/ThemeProvider';

export interface AppErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

function DefaultFallback({ onReset }: { onReset: () => void }): React.JSX.Element {
  const themeCtx = useContext(ThemeContext);

  if (themeCtx) {
    return (
      <ScreenContainer>
        <ErrorState
          title="Something Went Wrong"
          description="An unexpected error occurred while rendering this view. Please try reloading."
          retryLabel="Reload App View"
          onRetry={onReset}
        />
      </ScreenContainer>
    );
  }

  return (
    <View
      accessible
      accessibilityRole="alert"
      style={[
        styles.standaloneContainer,
        { backgroundColor: lightColors.background },
      ]}
    >
      <View
        style={[
          styles.standaloneCard,
          {
            backgroundColor: lightColors.surface,
            borderColor: lightColors.border,
            borderRadius: radius.lg,
            padding: spacing.xl,
          },
        ]}
      >
        <Text
          style={[
            typography.sectionHeading,
            styles.centeredText,
            { color: lightColors.textPrimary },
          ]}
        >
          Something Went Wrong
        </Text>
        <Text
          style={[
            typography.body,
            styles.centeredText,
            styles.description,
            { color: lightColors.textSecondary },
          ]}
        >
          An unexpected error occurred while rendering this view. Please try reloading.
        </Text>
        <View style={styles.actionSpacing}>
          <AppButton
            title="Reload App View"
            variant="primary"
            onPress={onReset}
            accessibilityLabel="Reload App View"
          />
        </View>
      </View>
    </View>
  );
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  override state: AppErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally do not log stack traces or component trees that may hold sensitive UI state.
  }

  private readonly handleReset = (): void => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return <DefaultFallback onReset={this.handleReset} />;
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  standaloneContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  standaloneCard: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    alignItems: 'center',
  },
  centeredText: {
    textAlign: 'center',
  },
  description: {
    marginTop: 8,
  },
  actionSpacing: {
    marginTop: 20,
  },
});
