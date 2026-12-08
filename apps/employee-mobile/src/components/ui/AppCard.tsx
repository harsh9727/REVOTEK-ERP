import React, { type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/hooks/useTheme';

export interface AppCardProps {
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function AppCard({
  title,
  subtitle,
  headerRight,
  children,
  style,
  accessibilityLabel,
}: AppCardProps): React.JSX.Element {
  const { theme } = useTheme();
  const hasHeader = Boolean(title || subtitle || headerRight);

  return (
    <View
      accessibilityLabel={accessibilityLabel ?? title}
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
          padding: theme.layout.cardPadding,
        },
        !theme.isDark ? styles.subtleLightShadow : undefined,
        style,
      ]}
    >
      {hasHeader ? (
        <View
          style={[
            styles.headerRow,
            children ? { marginBottom: theme.spacing.md } : undefined,
          ]}
        >
          <View style={styles.headerTextContainer}>
            {title ? (
              <Text
                style={[
                  theme.typography.cardHeading,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {title}
              </Text>
            ) : null}
            {subtitle ? (
              <Text
                style={[
                  theme.typography.caption,
                  styles.subtitle,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
          {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
  subtleLightShadow: Platform.select({
    ios: {
      shadowColor: '#102A43',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 6,
    },
    android: {
      elevation: 1,
    },
    default: {
      shadowColor: '#102A43',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 6,
    },
  }),
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextContainer: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
  headerRight: {
    alignSelf: 'flex-start',
  },
});
