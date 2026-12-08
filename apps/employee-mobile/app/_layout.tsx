import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppButton } from '@/components/ui/AppButton';
import { AppErrorBoundary } from '@/components/ui/AppErrorBoundary';
import { AppLoader } from '@/components/ui/AppLoader';
import { ErrorState } from '@/components/ui/ErrorState';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { AuthProvider } from '@/providers/AuthProvider';
import { resolveAuthNavigationDecision } from '@/services/auth/navigation-guard';
import { mobileQueryClient } from '@/services/query/query-client';
import { ThemeProvider } from '@/theme/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator(): React.JSX.Element {
  const { theme } = useTheme();
  const { status, user, error, retrySessionRestore, resetToLogin } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  const decision = resolveAuthNavigationDecision({
    status,
    segments,
    mustChangePassword: Boolean(user?.mustChangePassword),
  });

  useEffect(() => {
    if (status !== 'initializing') {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [status]);

  useEffect(() => {
    if (decision.action === 'redirect') {
      router.replace(decision.href);
    }
  }, [decision, router]);

  if (decision.action === 'show_init_error') {
    return (
      <View
        style={[
          styles.centeredShell,
          { backgroundColor: theme.colors.background },
        ]}
      >
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <ErrorState
          title="Unable to Verify Session"
          description={
            error?.message ??
            'Could not reach the Revotek ERP server to verify your session. Check your connection and try again.'
          }
          requestId={error?.requestId}
          retryLabel="Retry Connection"
          onRetry={() => {
            void retrySessionRestore();
          }}
        />
        <AppButton
          title="Return to Sign In"
          variant="outline"
          fullWidth
          style={styles.secondaryAction}
          onPress={() => {
            void resetToLogin();
          }}
        />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="settings/index" />
        <Stack.Screen name="settings/change-password" />
        <Stack.Screen name="ess/schedule" />
        <Stack.Screen name="ess/leave" />
        <Stack.Screen name="ess/payslips" />
        <Stack.Screen name="ess/documents" />
        <Stack.Screen name="ess/requests" />
        <Stack.Screen name="ess/announcements" />
      </Stack>

      {decision.action !== 'allow' ? (
        <View
          style={[
            styles.overlayLoader,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <AppLoader
            fullScreen
            message={
              status === 'loggingOut'
                ? 'Signing out securely...'
                : 'Restoring your Revotek session...'
            }
          />
        </View>
      ) : null}
    </>
  );
}

export default function RootLayout(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <ThemeProvider initialMode="light">
        <AppErrorBoundary>
          <QueryClientProvider client={mobileQueryClient}>
            <AuthProvider>
              <RootNavigator />
            </AuthProvider>
          </QueryClientProvider>
        </AppErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centeredShell: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  secondaryAction: {
    marginTop: 12,
  },
  overlayLoader: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
