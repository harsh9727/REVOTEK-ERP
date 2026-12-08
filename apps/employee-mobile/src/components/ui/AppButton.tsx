import React, { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/hooks/useTheme';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';
export type AppButtonSize = 'sm' | 'md' | 'lg';

export interface AppButtonProps {
  title: string;
  onPress?: () => void;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  fullWidth = false,
  leftIcon,
  style,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: AppButtonProps): React.JSX.Element {
  const { theme } = useTheme();
  const isDisabled = disabled || loading;

  const sizeMetrics = (() => {
    switch (size) {
      case 'sm':
        return {
          minHeight: 38,
          paddingHorizontal: theme.spacing.md,
          fontSize: 13.5,
        };
      case 'lg':
        return {
          minHeight: 52,
          paddingHorizontal: theme.spacing.xl,
          fontSize: 16,
        };
      case 'md':
      default:
        return {
          minHeight: theme.layout.touchTargetMinHeight,
          paddingHorizontal: theme.spacing.base,
          fontSize: 15,
        };
    }
  })();

  const palette = (() => {
    switch (variant) {
      case 'secondary':
        return {
          background: theme.colors.deepNavy,
          pressedBackground: theme.colors.darkBlue,
          borderColor: 'transparent',
          textColor: theme.colors.textInverse,
        };
      case 'outline':
        return {
          background: 'transparent',
          pressedBackground: theme.colors.primaryLight,
          borderColor: theme.colors.primary,
          textColor: theme.colors.primary,
        };
      case 'ghost':
        return {
          background: 'transparent',
          pressedBackground: theme.colors.surfaceMuted,
          borderColor: 'transparent',
          textColor: theme.colors.primary,
        };
      case 'primary':
      default:
        return {
          background: theme.colors.primary,
          pressedBackground: theme.colors.primaryPressed,
          borderColor: 'transparent',
          textColor: theme.colors.textInverse,
        };
    }
  })();

  return (
    <Pressable
      testID={testID}
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: sizeMetrics.minHeight,
          paddingHorizontal: sizeMetrics.paddingHorizontal,
          borderRadius: theme.radius.md,
          backgroundColor: pressed && !isDisabled ? palette.pressedBackground : palette.background,
          borderColor: palette.borderColor,
          borderWidth: variant === 'outline' ? 1.5 : 0,
          opacity: isDisabled ? 0.55 : 1,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        style,
      ]}
    >
      <View style={styles.contentRow}>
        {loading ? (
          <ActivityIndicator
            size="small"
            color={palette.textColor}
            style={styles.iconSpacer}
          />
        ) : leftIcon ? (
          <View style={styles.iconSpacer}>{leftIcon}</View>
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            theme.typography.buttonText,
            { color: palette.textColor, fontSize: sizeMetrics.fontSize },
          ]}
        >
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSpacer: {
    marginRight: 8,
  },
});
