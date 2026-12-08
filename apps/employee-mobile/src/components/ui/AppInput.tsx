import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/hooks/useTheme';

export interface AppInputProps {
  label: string;
  value?: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  errorMessage?: string;
  disabled?: boolean;
  secureTextEntry?: boolean;
  required?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoCorrect?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function AppInput({
  label,
  value,
  onChangeText,
  placeholder,
  errorMessage,
  disabled = false,
  secureTextEntry = false,
  required = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
  autoCorrect = false,
  style,
  accessibilityLabel,
  testID,
}: AppInputProps): React.JSX.Element {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = errorMessage
    ? theme.colors.danger
    : focused
      ? theme.colors.primary
      : theme.colors.border;

  return (
    <View style={[styles.container, style]}>
      <View style={styles.labelRow}>
        <Text style={[theme.typography.label, { color: theme.colors.textPrimary }]}>
          {label}
          {required ? (
            <Text style={{ color: theme.colors.danger }}> *</Text>
          ) : null}
        </Text>
      </View>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textMuted}
        editable={!disabled}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          styles.input,
          theme.typography.body,
          {
            minHeight: theme.layout.touchTargetMinHeight,
            borderRadius: theme.radius.md,
            borderColor,
            backgroundColor: disabled
              ? theme.colors.surfaceMuted
              : theme.colors.surface,
            color: disabled ? theme.colors.textSecondary : theme.colors.textPrimary,
            paddingHorizontal: theme.spacing.md,
          },
        ]}
      />
      {errorMessage ? (
        <Text
          accessibilityRole="alert"
          style={[
            theme.typography.caption,
            styles.errorText,
            { color: theme.colors.danger },
          ]}
        >
          {errorMessage}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  labelRow: {
    marginBottom: 6,
  },
  input: {
    borderWidth: 1.25,
    paddingVertical: 10,
  },
  errorText: {
    marginTop: 4,
  },
});
