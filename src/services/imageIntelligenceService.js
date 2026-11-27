import { getSupabaseClient } from '../lib/supabase/client';

export class ImageIntelligenceServiceError extends Error {
  constructor(message, { cause, code } = {}) {
    super(message, { cause });
    this.name = 'ImageIntelligenceServiceError';
    this.code = code;
  }
}

function unwrapRpc(data) {
  return Array.isArray(data) ? data[0] : data;
}

export async function listImageJobs(businessId, limit = 50) {
  const { data, error } = await getSupabaseClient().rpc(
    'image_intelligence_list_jobs',
    { p_business_id: businessId, p_limit: limit },
  );
  if (error) {
    throw new ImageIntelligenceServiceError(error.message, { code: error.code });
  }
  return Array.isArray(data) ? data : [];
}

export async function searchProductImages(businessId, fingerprint, limit = 8) {
  const { data, error } = await getSupabaseClient().rpc(
    'image_intelligence_search',
    {
      p_business_id: businessId,
      p_fingerprint: fingerprint,
      p_limit: limit,
    },
  );
  if (error) {
    throw new ImageIntelligenceServiceError(error.message, { code: error.code });
  }
  return Array.isArray(data) ? data : [];
}

export async function processImageJobs(businessId) {
  const { data, error } = await getSupabaseClient().functions.invoke(
    'image-intelligence',
    { body: { businessId } },
  );
  if (error) {
    throw new ImageIntelligenceServiceError(error.message, { code: error.code });
  }
  return unwrapRpc(data);
}
