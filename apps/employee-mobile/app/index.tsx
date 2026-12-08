import React from 'react';
import { Redirect } from 'expo-router';

export default function EntryRedirect(): React.JSX.Element {
  return <Redirect href="/(tabs)" />;
}
