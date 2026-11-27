import { getSupabaseClient } from '../../lib/supabase/client';

const DEFAULT_BUCKET = 'product-images';
const SIGNED_URL_SECONDS = 60 * 60;
const CACHE_TTL_MS = 50 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const signedUrlCache = new Map();

function cacheKey(bucket, path) {
  return `${bucket}|${path}`;
}

function readCachedUrl(key) {
  const entry = signedUrlCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    signedUrlCache.delete(key);
    return null;
  }
  return entry.url;
}

function cacheUrl(key, url) {
  if (signedUrlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = signedUrlCache.keys().next().value;
    if (oldestKey) signedUrlCache.delete(oldestKey);
  }
  signedUrlCache.set(key, { url, expiresAt: Date.now() + CACHE_TTL_MS });
}

export async function resolveMediaUrls(paths, { bucket = DEFAULT_BUCKET } = {}) {
  const uniquePaths = [...new Set((paths ?? []).filter(Boolean))];
  if (uniquePaths.length === 0) return new Map();

  const supabase = getSupabaseClient();
  const urls = new Map();

  for (const path of uniquePaths) {
    const cached = readCachedUrl(cacheKey(bucket, path));
    if (cached) urls.set(path, cached);
  }

  const unresolvedPaths = uniquePaths.filter((path) => !urls.has(path));
  if (unresolvedPaths.length > 0) {
    const { data: resolved, error: resolveError } = await supabase.rpc('media_resolve_image_urls', {
      p_paths: unresolvedPaths,
      p_width: null,
    });

    if (!resolveError) {
      for (const [path, url] of Object.entries(resolved ?? {})) {
        if (url) urls.set(path, url);
      }
    }
  }

  const pathsToSign = unresolvedPaths.filter(
    (path) => !urls.has(path) && !String(path).startsWith('cloudinary:'),
  );
  if (pathsToSign.length > 0) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrls(pathsToSign, SIGNED_URL_SECONDS);

    if (!error) {
      for (const item of data ?? []) {
        if (!item.signedUrl) continue;
        urls.set(item.path, item.signedUrl);
        cacheUrl(cacheKey(bucket, item.path), item.signedUrl);
      }
    }
  }

  return urls;
}

export function firstResolvedUrl(urls, path) {
  return path ? urls.get(path) ?? null : null;
}
