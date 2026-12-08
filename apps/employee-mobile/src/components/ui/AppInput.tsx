import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';

export interface AppInputProps {
  label: string;
  value?: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  errorMessage?: string;
  disabled?: boolean;
  secureTextEntry?: boolean;
  showPasswordToggle?: boolean;
  required?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoCorrect?: boolean;
  maxLength?: number;
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: TextInputProps['onSubmitEditing'];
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
  showPasswordToggle,
  required = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
  autoCorrect = false,
  maxLength,
  returnKeyType,
  onSubmitEditing,
  style,
  accessibilityLabel,
  testID,
}: AppInputProps): React.JSX.Element {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const canTogglePassword =
    (showPasswordToggle ?? secureTextEntry) && secureTextEntry && !disabled;

  const effectiveSecureEntry = secureTextEntry && !isPasswordVisible;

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
      <View
        style={[
          styles.inputShell,
          {
            minHeight: theme.layout.touchTargetMinHeight,
            borderRadius: theme.radius.md,
            borderColor,
            backgroundColor: disabled
              ? theme.colors.surfaceMuted
              : theme.colors.surface,
          },
        ]}
      >
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.textMuted}
          editable={!disabled}
          secureTextEntry={effectiveSecureEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          maxLength={maxLength}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityState={{ disabled }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.input,
            theme.typography.body,
            {
              color: disabled
                ? theme.colors.textSecondary
                : theme.colors.textPrimary,
              paddingLeft: theme.spacing.md,
              paddingRight: canTogglePassword ? theme.spacing.xs : theme.spacing.md,
            },
          ]}
        />
        {canTogglePassword ? (
          <Pressable
            accessible
            accessibilityRole="button"
            accessibilityLabel={
              isPasswordVisible ? 'Hide password' : 'Show password'
            }
            hitSlop={8}
            onPress={() => setIsPasswordVisible((prev) => !prev)}
            style={styles.toggleButton}
          >
            {isPasswordVisible ? (
              <EyeOff size={20} color={theme.colors.textSecondary} />
            ) : (
              <Eye size={20} color={theme.colors.textSecondary} />
            )}
          </Pressable>
        ) : null}
      </View>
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
  inputShell: {
    borderWidth: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    paddingVertical: 10,
  },
  toggleButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    marginTop: 4,
  },
});
