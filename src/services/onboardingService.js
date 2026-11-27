import { getSupabaseClient } from '../lib/supabase/client';

export class OnboardingServiceError extends Error {
  constructor(message, { cause, code } = {}) {
    super(message, { cause });
    this.name = 'OnboardingServiceError';
    this.code = code;
  }
}

function unwrapRpc(data) {
  return Array.isArray(data) ? data[0] : data;
}

export function mapOnboardingProgress(row) {
  if (!row) return null;
  return {
    businessId: row.business_id,
    coreActivated: Boolean(row.core_activated),
    whatsappPath: row.whatsapp_path,
    whatsappStatus: row.whatsapp_status,
    ownerApprovedMigration: Boolean(row.owner_approved_migration),
    notes: row.notes ?? null,
    externalAction: row.external_action ?? null,
    typeAnswers: row.type_answers ?? {},
    updatedAt: row.updated_at,
  };
}

export async function getOnboardingProgress(businessId) {
  const { data, error } = await getSupabaseClient().rpc(
    'workspace_get_onboarding_progress',
    { p_business_id: businessId },
  );
  if (error) {
    throw new OnboardingServiceError(error.message, { code: error.code });
  }
  return mapOnboardingProgress(unwrapRpc(data));
}

export async function updateOnboardingProgress({
  businessId,
  whatsappPath,
  whatsappStatus,
  ownerApprovedMigration,
  notes,
  externalAction,
}) {
  const { data, error } = await getSupabaseClient().rpc(
    'workspace_set_onboarding_progress',
    {
      p_business_id: businessId,
      p_whatsapp_path: whatsappPath ?? null,
      p_whatsapp_status: whatsappStatus ?? null,
      p_owner_approved_migration: ownerApprovedMigration ?? null,
      p_notes: notes ?? null,
      p_external_action: externalAction ?? null,
    },
  );
  if (error) {
    throw new OnboardingServiceError(error.message, { code: error.code });
  }
  return mapOnboardingProgress(unwrapRpc(data));
}

export async function saveOnboardingAnswers(businessId, answers) {
  const { data, error } = await getSupabaseClient().rpc(
    'workspace_set_onboarding_answers',
    {
      p_business_id: businessId,
      p_answers: answers ?? {},
    },
  );
  if (error) {
    throw new OnboardingServiceError(error.message, { code: error.code });
  }
  return mapOnboardingProgress(unwrapRpc(data));
}
