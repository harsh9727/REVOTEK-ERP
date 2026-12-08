import * as Location from 'expo-location';

export interface ForegroundLocationCaptureResult {
  status: 'granted' | 'denied' | 'unavailable';
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  altitudeMeters: number | null;
  isMockLocation: boolean;
  capturedAt: string | null;
  explanation: string;
}

const LOCATION_TIMEOUT_MS = 10_000;

/**
 * Captures a single foreground-only location sample during attendance check-in/out.
 * Continuous background location tracking is strictly prohibited.
 */
export async function captureForegroundAttendanceLocation(): Promise<ForegroundLocationCaptureResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      return {
        status: 'denied',
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        altitudeMeters: null,
        isMockLocation: false,
        capturedAt: null,
        explanation:
          'Foreground location permission was denied. Standard office attendance can proceed without GPS unless a field GPS policy is enforced.',
      };
    }

    const fixPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    let timerId: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => reject(new Error('Location timeout')), LOCATION_TIMEOUT_MS);
    });

    let fix: Location.LocationObject;
    try {
      fix = await Promise.race([fixPromise, timeoutPromise]);
    } finally {
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
    }
    return {
      status: 'granted',
      latitude: fix.coords.latitude,
      longitude: fix.coords.longitude,
      accuracyMeters:
        typeof fix.coords.accuracy === 'number' ? Math.round(fix.coords.accuracy) : null,
      altitudeMeters:
        typeof fix.coords.altitude === 'number' ? Math.round(fix.coords.altitude) : null,
      isMockLocation: Boolean(fix.mocked),
      capturedAt: new Date(fix.timestamp || Date.now()).toISOString(),
      explanation: 'Foreground location verified for this attendance punch.',
    };
  } catch {
    return {
      status: 'unavailable',
      latitude: null,
      longitude: null,
      accuracyMeters: null,
      altitudeMeters: null,
      isMockLocation: false,
      capturedAt: null,
      explanation:
        'GPS signal was unavailable within the capture window. Standard attendance submission will continue if allowed by HR policy.',
    };
  }
}
