import React, { type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';

export interface ScreenContainerProps {
  children: ReactNode;
  scrollable?: boolean;
  keyboardAvoiding?: boolean;
  edges?: readonly Edge[];
  refreshControl?: React.JSX.Element;
  contentStyle?: ViewStyle;
  style?: ViewStyle;
}

export function ScreenContainer({
  children,
  scrollable = true,
  keyboardAvoiding = false,
  edges = ['top', 'left', 'right'],
  refreshControl,
  contentStyle,
  style,
}: ScreenContainerProps): React.JSX.Element {
  const { theme } = useTheme();

  const innerContent = (
    <View
      style={[
        styles.contentInner,
        {
          maxWidth: theme.layout.maxContentWidth,
          paddingHorizontal: theme.layout.screenHorizontalPadding,
          paddingTop: theme.layout.screenVerticalPadding,
          paddingBottom: theme.spacing.xxl,
        },
        contentStyle,
      ]}
    >
      {children}
    </View>
  );

  const body = scrollable ? (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
    >
      {innerContent}
    </ScrollView>
  ) : (
    <View style={styles.nonScrollBody}>{innerContent}</View>
  );

  const wrappedBody = keyboardAvoiding ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {body}
    </KeyboardAvoidingView>
  ) : (
    body
  );

  return (
    <SafeAreaView
      edges={edges}
      style={[
        styles.flex,
        { backgroundColor: theme.colors.background },
        style,
      ]}
    >
      {wrappedBody}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },
  nonScrollBody: {
    flex: 1,
    alignItems: 'center',
  },
  contentInner: {
    width: '100%',
  },
});
