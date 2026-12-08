import type { TextStyle } from 'react-native';

export const typography = {
  screenHeading: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.3,
  } satisfies TextStyle,
  sectionHeading: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.1,
  } satisfies TextStyle,
  cardHeading: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  } satisfies TextStyle,
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  } satisfies TextStyle,
  bodyMedium: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  } satisfies TextStyle,
  label: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
  } satisfies TextStyle,
  caption: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '400',
  } satisfies TextStyle,
  buttonText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  } satisfies TextStyle,
} as const;

export type AppTypography = typeof typography;
