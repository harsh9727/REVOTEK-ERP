import React from 'react';
import { Redirect } from 'expo-router';
import { AppLoader } from '@/components/ui/AppLoader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useAuth } from '@/hooks/useAuth';

export default function EntryRedirect(): React.JSX.Element {
  const { status, isAuthenticated, user } = useAuth();

  if (status === 'initializing' || status === 'loggingOut') {
    return (
      <ScreenContainer scrollable={false}>
        <AppLoader fullScreen message="Preparing workspace..." />
      </ScreenContainer>
    );
  }

  if (isAuthenticated) {
    if (user?.mustChangePassword) {
      return <Redirect href="/settings/change-password" />;
    }
    return <Redirect href="/(tabs)" />;
  }

  return <Redirect href="/(auth)/login" />;
}
