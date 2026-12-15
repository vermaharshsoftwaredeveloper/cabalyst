import admin, { ensureFirebaseInitialized } from '../config/firebase.js';

export function normalizeFirebasePath(filePathOrUrl, bucketName) {
  if (!filePathOrUrl) return '';
  let normalized = String(filePathOrUrl).trim();
  const googleApisPrefix = `https://storage.googleapis.com/${bucketName}/`;
  if (normalized.startsWith(googleApisPrefix)) {
    normalized = normalized.slice(googleApisPrefix.length);
  }
  const firebasestoragePrefix = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/`;
  if (normalized.startsWith(firebasestoragePrefix)) {
    const encodedPath = normalized.slice(firebasestoragePrefix.length).split('?')[0];
    try {
      normalized = decodeURIComponent(encodedPath);
    } catch {
      normalized = encodedPath;
    }
  }
  return normalized.replace(/^\/+/, '');
}

async function resolveFirebaseFileRef(filePathOrUrl) {
  if (!filePathOrUrl) return null;
  await ensureFirebaseInitialized();
  const bucket = admin.storage().bucket();
  const normalizedPath = normalizeFirebasePath(filePathOrUrl, bucket.name);
  if (!normalizedPath) return null;
  return { bucket, file: bucket.file(normalizedPath), filePath: normalizedPath };
}

export async function uploadFileToFirebase(fileBuffer, filePath, mimetype) {
  try {
    if (!fileBuffer || !filePath || !mimetype) {
      throw new Error("fileBuffer, filePath, and mimetype are required for upload.");
    }

    await ensureFirebaseInitialized();
    const bucket = admin.storage().bucket();
    const file = bucket.file(filePath);

    const stream = file.createWriteStream({
      metadata: {
        contentType: mimetype,
      },
      public: true, // This makes the file publicly accessible via direct URL
    });

    await new Promise((resolve, reject) => {
      stream.on('error', (err) => {
        console.error("Stream error in uploadFileToFirebase:", err);
        reject(err);
      });
      stream.on('finish', resolve);
      stream.end(fileBuffer);
    });

    return `https://storage.googleapis.com/${bucket.name}/${filePath}`;
  } catch (err) {
    console.error("Upload to Firebase error:", err);
    throw err;
  }
}

export async function deleteFileFromFirebase(filePathOrUrl) {
  if (!filePathOrUrl) return false;
  try {
    const ref = await resolveFirebaseFileRef(filePathOrUrl);
    if (!ref) return false;
    await ref.file.delete({ ignoreNotFound: true });
    return true;
  } catch (err) {
    console.error("Delete from Firebase error:", err);
    return false;
  }
}

export async function getFirebaseFileMetadata(filePathOrUrl) {
  const ref = await resolveFirebaseFileRef(filePathOrUrl);
  if (!ref) return null;
  try {
    const [metadata] = await ref.file.getMetadata();
    return {
      filePath: ref.filePath,
      contentType: metadata?.contentType || 'application/octet-stream',
      sizeBytes: Number(metadata?.size || 0),
    };
  } catch {
    return null;
  }
}

export async function downloadFileBufferFromFirebase(filePathOrUrl) {
  const ref = await resolveFirebaseFileRef(filePathOrUrl);
  if (!ref) {
    throw new Error('Invalid Firebase storage file path.');
  }
  const [exists] = await ref.file.exists();
  if (!exists) {
    throw new Error('File does not exist in Firebase Storage.');
  }
  const [[buffer], [metadata]] = await Promise.all([
    ref.file.download(),
    ref.file.getMetadata().catch(() => [{}]),
  ]);
  return {
    buffer,
    filePath: ref.filePath,
    contentType: metadata?.contentType || 'application/octet-stream',
    sizeBytes: Number(metadata?.size || buffer?.length || 0),
  };
}

export async function getFirebaseFileDownloadUrl(filePathOrUrl, expiresInMinutes = 15) {
  const ref = await resolveFirebaseFileRef(filePathOrUrl);
  if (!ref) return null;
  try {
    const [signedUrl] = await ref.file.getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + expiresInMinutes * 60 * 1000,
    });
    return signedUrl;
  } catch {
    return `https://storage.googleapis.com/${ref.bucket.name}/${ref.filePath}`;
  }
}
