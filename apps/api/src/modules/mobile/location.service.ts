import type { ActionLocationType, GeofenceStatus } from '@revotek/shared';
import { eq } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import { actionLocationEvents, sites } from '../../db/schema/index.js';
import { ValidationError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';

const EARTH_RADIUS_METERS = 6_371_000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const MAX_PAST_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_GEOFENCE_RADIUS_METERS = 250;

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function validateCapturedAtBounds(capturedAt?: string | null): Date {
  if (!capturedAt) return new Date();
  const parsed = new Date(capturedAt);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError('Invalid GPS capturedAt timestamp');
  }
  const now = Date.now();
  if (parsed.getTime() > now + MAX_FUTURE_SKEW_MS) {
    throw new ValidationError('GPS capturedAt timestamp cannot be more than 5 minutes in the future');
  }
  if (parsed.getTime() < now - MAX_PAST_AGE_MS) {
    throw new ValidationError('GPS capturedAt timestamp cannot be older than 30 days');
  }
  return parsed;
}

export interface RecordActionLocationInput {
  userId: string;
  employeeId?: string | null;
  actionType: ActionLocationType;
  entityType: string;
  entityId: string;
  siteId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  altitudeMeters?: number | null;
  isMockLocation?: boolean;
  capturedAt?: string | null;
  deviceId?: string | null;
  appVersion?: string | null;
  metadata?: Record<string, unknown>;
  requireCoordinates?: boolean;
}

export interface ActionLocationResult {
  id: string;
  geofenceStatus: GeofenceStatus;
  distanceFromSiteMeters: number | null;
  isMockLocation: boolean;
  capturedAt: string;
}

export async function recordActionLocationEvent(
  input: RecordActionLocationInput,
): Promise<ActionLocationResult | null> {
  const hasCoords =
    typeof input.latitude === 'number' &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.longitude);

  if (!hasCoords) {
    if (input.requireCoordinates) {
      throw new ValidationError('Foreground GPS coordinates (latitude and longitude) are required');
    }
    return null;
  }

  const latitude = input.latitude as number;
  const longitude = input.longitude as number;
  const capturedDate = validateCapturedAtBounds(input.capturedAt);
  const db = getDb();

  let geofenceStatus: GeofenceStatus = 'not_evaluated';
  let distanceFromSiteMeters: number | null = null;
  let evaluatedRadiusMeters: number | null = null;

  if (input.siteId) {
    const [siteRow] = await db
      .select({
        id: sites.id,
        latitude: sites.latitude,
        longitude: sites.longitude,
        geofenceRadiusMeters: sites.geofenceRadiusMeters,
      })
      .from(sites)
      .where(eq(sites.id, input.siteId))
      .limit(1);

    if (!siteRow || siteRow.latitude == null || siteRow.longitude == null) {
      geofenceStatus = 'site_coords_missing';
    } else {
      const siteLat = Number(siteRow.latitude);
      const siteLng = Number(siteRow.longitude);
      if (Number.isFinite(siteLat) && Number.isFinite(siteLng)) {
        distanceFromSiteMeters = Math.round(
          haversineDistanceMeters(latitude, longitude, siteLat, siteLng),
        );
        evaluatedRadiusMeters = siteRow.geofenceRadiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS;
        geofenceStatus =
          distanceFromSiteMeters <= evaluatedRadiusMeters
            ? 'within_geofence'
            : 'outside_geofence';
      } else {
        geofenceStatus = 'site_coords_missing';
      }
    }
  }

  const isMockLocation = Boolean(input.isMockLocation);
  const [created] = await db
    .insert(actionLocationEvents)
    .values({
      userId: input.userId,
      employeeId: input.employeeId ?? null,
      actionType: input.actionType,
      entityType: input.entityType,
      entityId: input.entityId,
      siteId: input.siteId ?? null,
      latitude: latitude.toFixed(7),
      longitude: longitude.toFixed(7),
      accuracyMeters:
        input.accuracyMeters != null ? input.accuracyMeters.toFixed(2) : null,
      altitudeMeters:
        input.altitudeMeters != null ? input.altitudeMeters.toFixed(2) : null,
      distanceFromSiteMeters,
      geofenceStatus,
      isMockLocation,
      deviceId: input.deviceId?.slice(0, 128) ?? null,
      appVersion: input.appVersion?.slice(0, 40) ?? null,
      capturedAt: capturedDate,
      metadataJson: {
        ...(input.metadata ?? {}),
        ...(evaluatedRadiusMeters != null ? { evaluatedRadiusMeters } : {}),
      },
    })
    .returning({ id: actionLocationEvents.id, capturedAt: actionLocationEvents.capturedAt });

  if (isMockLocation) {
    await recordAuditEvent({
      actorUserId: input.userId,
      module: 'mobile',
      action: 'mobile.mock_location_detected',
      entityType: input.entityType,
      entityId: input.entityId,
      afterData: {
        actionType: input.actionType,
        siteId: input.siteId ?? null,
        latitude,
        longitude,
        geofenceStatus,
        distanceFromSiteMeters,
        deviceId: input.deviceId ?? null,
        appVersion: input.appVersion ?? null,
      },
    });
  }

  return {
    id: created!.id,
    geofenceStatus,
    distanceFromSiteMeters,
    isMockLocation,
    capturedAt: created!.capturedAt.toISOString(),
  };
}
