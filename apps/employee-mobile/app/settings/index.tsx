import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Info, KeyRound, Moon, Sun } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getMobileEnvSafe } from '@/config/env';
import { useTheme } from '@/hooks/useTheme';
import { formatApiHostPreview, formatEnvironmentLabel } from '@/utils/formatters';
import type { ThemeMode } from '@/types/common';

export default function SettingsScreen(): React.JSX.Element {
  const { theme, mode, setMode } = useTheme();
  const router = useRouter();
  const envResult = useMemo(() => getMobileEnvSafe(), []);

  const renderThemeOption = (
    optionMode: ThemeMode,
    title: string,
    description: string,
    icon: React.JSX.Element,
  ): React.JSX.Element => {
    const selected = mode === optionMode;
    return (
      <Pressable
        key={optionMode}
        accessible
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={`${title} theme option`}
        onPress={() => setMode(optionMode)}
        style={({ pressed }) => [
          styles.themeOption,
          {
            borderRadius: theme.radius.md,
            borderColor: selected ? theme.colors.primary : theme.colors.border,
            backgroundColor: selected
              ? theme.colors.primaryLight
              : pressed
                ? theme.colors.surfaceMuted
                : theme.colors.surface,
            padding: theme.spacing.md,
          },
        ]}
      >
        <View style={styles.optionLeft}>
          {icon}
          <View style={styles.optionText}>
            <Text style={[theme.typography.label, { color: theme.colors.textPrimary }]}>
              {title}
            </Text>
            <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
              {description}
            </Text>
          </View>
        </View>
        <StatusBadge
          label={selected ? 'Active' : 'Select'}
          tone={selected ? 'primary' : 'neutral'}
        />
      </Pressable>
    );
  };

  return (
    <ScreenContainer>
      <AppHeader
        title="Settings"
        subtitle="App Information & Theme"
        onBack={() => router.back()}
      />

      <AppCard
        title="Appearance"
        subtitle="Light mode is the default Revotek corporate theme"
        style={styles.cardGap}
      >
        <View style={{ gap: theme.spacing.sm }}>
          {renderThemeOption(
            'light',
            'Light Mode',
            'High-contrast corporate daylight theme',
            <Sun size={20} color={theme.colors.primary} />,
          )}
          {renderThemeOption(
            'dark',
            'Dark Mode',
            'Low-glare theme for low-light field environments',
            <Moon size={20} color={theme.colors.secondaryBlue} />,
          )}
        </View>
      </AppCard>

      <AppCard
        title="App Information"
        subtitle="Environment & Build Metadata"
        headerRight={<Info size={20} color={theme.colors.primary} />}
      >
        <View style={{ gap: theme.spacing.md }}>
          <View style={styles.infoRow}>
            <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
              Application
            </Text>
            <Text style={[theme.typography.label, { color: theme.colors.textPrimary }]}>
              {envResult.ok ? envResult.env.appName : envResult.appName}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
              Version
            </Text>
            <Text style={[theme.typography.label, { color: theme.colors.textPrimary }]}>
              {envResult.ok ? envResult.env.appVersion : envResult.appVersion}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
              Environment
            </Text>
            <StatusBadge
              label={formatEnvironmentLabel(
                envResult.ok ? envResult.env.appEnv : envResult.appEnv,
              )}
              tone={
                (envResult.ok ? envResult.env.isDevelopment : envResult.isDevelopment)
                  ? 'warning'
                  : 'success'
              }
            />
          </View>
          <View style={styles.infoRowColumn}>
            <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
              API Configuration
            </Text>
            {envResult.ok ? (
              <Text
                numberOfLines={2}
                style={[
                  theme.typography.caption,
                  styles.apiUrlText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatApiHostPreview(envResult.env.apiBaseUrl)}
              </Text>
            ) : (
              <View style={{ gap: theme.spacing.xs }}>
                <StatusBadge label="Configuration Required" tone="danger" />
                <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                  {envResult.errorMessage}
                </Text>
              </View>
            )}
          </View>
        </View>
      </AppCard>

      <AppCard
        title="Security"
        subtitle="Manage account password credentials"
      >
        <AppButton
          title="Change Password"
          variant="outline"
          fullWidth
          leftIcon={<KeyRound size={18} color={theme.colors.primary} />}
          onPress={() => router.push('/settings/change-password')}
        />
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  themeOption: {
    borderWidth: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 56,
  },
  optionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  optionText: {
    flex: 1,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoRowColumn: {
    gap: 4,
  },
  apiUrlText: {
    fontWeight: '600',
  },
});
