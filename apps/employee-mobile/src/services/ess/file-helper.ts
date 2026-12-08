import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export interface SelectedMobileFile {
  uri: string;
  filename: string;
  mimeType: string;
  bytes: number;
}

function resolveActualFileSize(uri: string, reportedSize: number | null | undefined, fallbackBytes: number): number {
  if (typeof reportedSize === 'number' && reportedSize > 0) {
    return reportedSize;
  }
  try {
    const file = new File(uri);
    if (typeof file.size === 'number' && file.size > 0) {
      return file.size;
    }
  } catch {
    // Ignore unsupported local URI schemes in web preview or test stubs
  }
  return fallbackBytes;
}

export async function pickProfileImageFile(): Promise<SelectedMobileFile | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo library permission is required to choose a profile picture.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.45,
  });

  if (result.canceled || !result.assets[0]) {
    return null;
  }

  const asset = result.assets[0];
  return {
    uri: asset.uri,
    filename: asset.fileName ?? `profile-${Date.now()}.jpg`,
    mimeType: asset.mimeType ?? 'image/jpeg',
    bytes: resolveActualFileSize(asset.uri, asset.fileSize, 200_000),
  };
}

export async function pickSupportingDocumentFile(): Promise<SelectedMobileFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets[0]) {
    return null;
  }

  const asset = result.assets[0];
  return {
    uri: asset.uri,
    filename: asset.name || `document-${Date.now()}.pdf`,
    mimeType: asset.mimeType ?? 'application/pdf',
    bytes: resolveActualFileSize(asset.uri, asset.size, 100_000),
  };
}

export async function downloadAndShareRemoteFile(input: {
  url: string;
  filename: string;
  mimeType: string;
  headers?: Record<string, string>;
}): Promise<void> {
  if (Platform.OS === 'web') {
    throw new Error('Secure native file download requires Android or iOS.');
  }

  const sanitized = input.filename.replace(/[^a-zA-Z0-9._-]/g, '_') || `file-${Date.now()}.pdf`;
  const destination = new File(Paths.cache, sanitized);
  const downloaded = await File.downloadFileAsync(input.url, destination, {
    headers: input.headers,
    idempotent: true,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(downloaded.uri, {
      mimeType: input.mimeType,
      dialogTitle: sanitized,
    });
  }
}
