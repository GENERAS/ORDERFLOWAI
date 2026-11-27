import { getSupabaseClient } from '../lib/supabase/client';

export function toWorkspaceModuleServiceError(error) {
  if (error instanceof Error) return error;

  const message = String(
    error?.message ?? error?.hint ?? error?.details ?? 'Workspace module request failed.',
  );
  const normalized = new Error(message);
  normalized.code = error?.code ?? null;
  normalized.details = error?.details ?? null;
  normalized.hint = error?.hint ?? null;
  return normalized;
}

function mapModule(row) {
  return {
    code: row.module_code,
    label: row.label,
    route: row.route ?? null,
    category: row.category,
    enabled: Boolean(row.enabled),
    source: row.source ?? 'default',
  };
}

export async function fetchWorkspaceModules(businessId) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('workspace_get_modules', {
    p_business_id: businessId,
  });

  if (error) throw toWorkspaceModuleServiceError(error);
  return (data ?? []).map(mapModule);
}

export async function updateWorkspaceBusinessType(businessId, businessType) {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('workspace_set_business_type', {
    p_business_id: businessId,
    p_business_type: businessType,
  });

  if (error) throw toWorkspaceModuleServiceError(error);
}

export async function updateWorkspaceModule(businessId, moduleCode, enabled) {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('workspace_set_module', {
    p_business_id: businessId,
    p_module_code: moduleCode,
    p_enabled: enabled,
  });

  if (error) throw toWorkspaceModuleServiceError(error);
}
