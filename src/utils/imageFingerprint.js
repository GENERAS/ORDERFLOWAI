function fingerprintFor(bytes) {
  const result = [];
  for (let index = 0; index < 64; index += 1) {
    const offset = Math.floor((index * bytes.length) / 64);
    result.push(bytes[Math.min(offset, bytes.length - 1)] ?? 0);
  }
  return result;
}

function toHex(bytes) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function fingerprintImageFile(file) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw new Error('Choose an image file.');
  }
  if (!String(file.type || '').startsWith('image/')) {
    throw new Error('Choose a PNG, JPEG, WebP or other supported image file.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Choose an image smaller than 10 MB.');
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const dimensions = { width: null, height: null };

  try {
    const bitmap = await createImageBitmap(file);
    dimensions.width = bitmap.width;
    dimensions.height = bitmap.height;
    bitmap.close?.();
  } catch {
    dimensions.width = null;
    dimensions.height = null;
  }

  return {
    contentHash: toHex(new Uint8Array(digest)),
    fingerprint: fingerprintFor(bytes),
    mimeType: file.type,
    fileSize: file.size,
    width: dimensions.width,
    height: dimensions.height,
  };
}
