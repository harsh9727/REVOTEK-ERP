import React, { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';

export interface AppHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightAction?: ReactNode;
  style?: ViewStyle;
}

export function AppHeader({
  title,
  subtitle,
  onBack,
  rightAction,
  style,
}: AppHeaderProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.headerContainer,
        { marginBottom: theme.spacing.base },
        style,
      ]}
    >
      <View style={styles.leftRow}>
        {onBack ? (
          <Pressable
            accessible
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
            onPress={onBack}
            style={({ pressed }) => [
              styles.backButton,
              {
                borderRadius: theme.radius.md,
                borderColor: theme.colors.border,
                backgroundColor: pressed
                  ? theme.colors.surfaceMuted
                  : theme.colors.surface,
                marginRight: theme.spacing.md,
              },
            ]}
          >
            <ArrowLeft size={20} color={theme.colors.textPrimary} />
          </Pressable>
        ) : null}
        <View style={styles.titleBlock}>
          <Text
            numberOfLines={2}
            accessibilityRole="header"
            style={[
              theme.typography.screenHeading,
              { color: theme.colors.textPrimary },
            ]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={2}
              style={[
                theme.typography.bodyMedium,
                styles.subtitle,
                { color: theme.colors.textSecondary },
              ]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {rightAction ? <View style={styles.rightSlot}>{rightAction}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 44,
    height: 44,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleBlock: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
  rightSlot: {
    alignSelf: 'flex-start',
  },
});
