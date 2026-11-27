import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class ApiError extends Error {
  constructor(message, status = 500, code = 'IMAGE_INTELLIGENCE_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function errorResponse(error) {
  const status = error instanceof ApiError ? error.status : 500;
  const code = error instanceof ApiError ? error.code : 'IMAGE_INTELLIGENCE_ERROR';
  const message = error instanceof ApiError
    ? error.message
    : 'Images could not be processed.';
  if (!(error instanceof ApiError)) {
    console.error('image-intelligence error', error?.name || 'unknown');
  }
  return jsonResponse({ error: true, message, code, status }, status);
}

function requiredEnv(name) {
  const value = Deno.env.get(name);
  if (!value) throw new ApiError(`${name} is not configured.`, 503, '503');
  return value;
}

function createUserClient(authorization) {
  return createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
}

function createServiceRoleClient() {
  return createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function authenticate(client, authorization) {
  const token = String(authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new ApiError('Sign in to process images.', 401, '28000');
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) throw new ApiError('Sign in to process images.', 401, '28000');
  return data.user;
}

async function requireAccess(client, businessId) {
  const { data, error } = await client.rpc('has_business_role', {
    target_business_id: businessId,
    allowed_roles: ['owner', 'admin', 'manager', 'staff'],
  });
  if (error) throw new ApiError(error.message, 400, error.code || '400');
  if (data !== true) throw new ApiError('You cannot process images for this workspace.', 403, '42501');
}

async function callRpc(client, name, params) {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new ApiError(error.message, 400, error.code || '400');
  return Array.isArray(data) ? data[0] : data;
}

function fingerprintFor(bytes) {
  const result = [];
  for (let index = 0; index < 64; index += 1) {
    const offset = Math.floor((index * bytes.length) / 64);
    result.push(bytes[Math.min(offset, bytes.length - 1)] ?? 0);
  }
  return result;
}

async function hashFor(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function dimensionsFor(bytes, mimeType) {
  if (mimeType === 'image/png' && bytes.length >= 24) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (mimeType === 'image/jpeg') {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
      }
      const segmentLength = bytes[offset + 2] * 256 + bytes[offset + 3];
      offset += segmentLength + 2;
    }
  }
  return { width: null, height: null };
}

function base64For(bytes) {
  let binary = '';
  const chunkSize = 8192;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function fetchWithTimeout(url, init = {}, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ApiError('The image provider took too long to respond.', 504, '504');
    }
    throw new ApiError('The image provider could not be reached.', 502, '502');
  } finally {
    clearTimeout(timer);
  }
}

async function loadMedia(serviceClient, job) {
  if (job.media_asset_id) {
    const { data: asset, error } = await serviceClient
      .from('media_assets')
      .select('id, business_id, bucket, provider_file_id, mime_type, file_size, status')
      .eq('id', job.media_asset_id)
      .maybeSingle();
    if (error) throw new ApiError(error.message, 400, error.code || '400');
    if (!asset || asset.business_id !== job.business_id || asset.status !== 'ready') {
      throw new ApiError('The product image is no longer available.', 404, '404');
    }
    const { data: file, error: downloadError } = await serviceClient.storage
      .from(asset.bucket)
      .download(asset.provider_file_id);
    if (downloadError || !file) {
      throw new ApiError('The product image could not be downloaded.', 404, '404');
    }
    return {
      bytes: new Uint8Array(await file.arrayBuffer()),
      mimeType: asset.mime_type || file.type || 'application/octet-stream',
      fileSize: asset.file_size,
      source: asset,
    };
  }

  if (job.source === 'whatsapp_customer' && job.provider_media_id && job.connection_id) {
    const context = await callRpc(serviceClient, 'communication_get_channel_token', {
      p_connection_id: job.connection_id,
    });
    if (!context?.access_token) {
      throw new ApiError('The WhatsApp connection is unavailable.', 410, '410');
    }
    const version = Deno.env.get('META_GRAPH_API_VERSION') || 'v25.0';
    const response = await fetchWithTimeout(
      `https://graph.facebook.com/${version}/${encodeURIComponent(job.provider_media_id)}`,
      { headers: { Authorization: `Bearer ${context.access_token}` } },
    );
    if (!response.ok) {
      throw new ApiError('The customer image could not be downloaded.', 502, '502');
    }
    const mimeType = response.headers.get('content-type') || 'image/jpeg';
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      mimeType,
      fileSize: null,
      source: null,
    };
  }

  throw new ApiError('The image job has no downloadable source.', 400, '22023');
}

async function analyze(bytes, mimeType) {
  const endpoint = Deno.env.get('IMAGE_INTELLIGENCE_ENDPOINT');
  const apiKey = Deno.env.get('IMAGE_INTELLIGENCE_API_KEY');
  const hash = await hashFor(bytes);
  const fingerprint = fingerprintFor(bytes);
  const dimensions = dimensionsFor(bytes, mimeType);

  const result = {
    contentHash: hash,
    fingerprint,
    width: dimensions.width,
    height: dimensions.height,
    mimeType,
    fileSize: bytes.length,
    description: null,
    attributes: {},
    ocrText: null,
    embedding: null,
    modelVersion: 'local-byte-fingerprint-v1',
    externalAction: null,
  };

  if (!endpoint || !apiKey) {
    result.externalAction =
      'Configure an image understanding provider for descriptions, OCR and semantic embeddings. Exact and near-duplicate detection is active.';
    return result;
  }

  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      imageBase64: base64For(bytes),
      mimeType,
      expectedFingerprintLength: 64,
    }),
  });
  if (!response.ok) {
    throw new ApiError('The image understanding provider rejected the image.', 502, '502');
  }
  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== 'object') {
    throw new ApiError('The image understanding provider returned an invalid response.', 502, '502');
  }

  if (typeof payload.description === 'string') {
    result.description = payload.description.slice(0, 2000);
  }
  if (payload.attributes && typeof payload.attributes === 'object' && !Array.isArray(payload.attributes)) {
    result.attributes = payload.attributes;
  }
  if (typeof payload.ocrText === 'string') {
    result.ocrText = payload.ocrText.slice(0, 5000);
  }
  if (Array.isArray(payload.embedding) && payload.embedding.every((value) => Number.isFinite(value))) {
    result.embedding = payload.embedding.slice(0, 2048);
  }
  if (typeof payload.modelVersion === 'string') {
    result.modelVersion = payload.modelVersion.slice(0, 120);
  }
  result.externalAction = null;
  return result;
}

async function processJobs(serviceClient, businessId, jobId = null) {
  let query = serviceClient
    .from('image_processing_jobs')
    .select('id, business_id, media_asset_id, source, provider_media_id, connection_id, conversation_id, status, attempts')
    .eq('business_id', businessId)
    .in('status', ['pending', 'failed'])
    .lt('attempts', 5)
    .order('created_at', { ascending: true })
    .limit(10);
  if (jobId) query = query.eq('id', jobId);

  const { data: jobs, error: loadError } = await query;
  if (loadError) throw new ApiError(loadError.message, 400, loadError.code || '400');

  let processed = 0;
  let failed = 0;
  const errors = [];

  for (const job of jobs ?? []) {
    try {
      await callRpc(serviceClient, 'image_intelligence_claim_job', { p_job_id: job.id });
      const media = await loadMedia(serviceClient, job);
      const analysis = await analyze(media.bytes, media.mimeType);
      await callRpc(serviceClient, 'image_intelligence_complete_job', {
        p_job_id: job.id,
        p_content_hash: analysis.contentHash,
        p_fingerprint: analysis.fingerprint,
        p_width: analysis.width,
        p_height: analysis.height,
        p_mime_type: analysis.mimeType,
        p_file_size: analysis.fileSize,
        p_description: analysis.description,
        p_attributes: analysis.attributes,
        p_ocr_text: analysis.ocrText,
        p_embedding: analysis.embedding ?? null,
        p_model_version: analysis.modelVersion,
        p_external_action: analysis.externalAction,
      });
      processed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Image processing failed.';
      await callRpc(serviceClient, 'image_intelligence_fail_job', {
        p_job_id: job.id,
        p_error_message: message,
      }).catch(() => null);
      failed += 1;
      errors.push({ jobId: job.id, message });
    }
  }

  return { processed, failed, errors };
}

async function processRequest(request) {
  const authorization = request.headers.get('Authorization');
  const userClient = createUserClient(authorization);
  await authenticate(userClient, authorization);

  let body = null;
  try {
    body = await request.json();
  } catch {
    throw new ApiError('Provide a valid JSON request body.', 400, '22023');
  }

  const businessId = String(body?.businessId ?? '').trim();
  if (!businessId) throw new ApiError('A workspace is required.', 400, '22023');
  await requireAccess(userClient, businessId);

  const serviceClient = createServiceRoleClient();
  return processJobs(serviceClient, businessId, body.jobId || null);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (request.method !== 'POST') {
    return errorResponse(new ApiError('Method not allowed.', 405, '405'));
  }
  try {
    return jsonResponse(await processRequest(request));
  } catch (error) {
    return errorResponse(error);
  }
});
