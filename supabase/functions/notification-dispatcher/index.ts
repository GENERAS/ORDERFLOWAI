import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import {
  sendWhatsappCommerceText,
  sendWhatsappGraphPayload,
} from '../_shared/whatsapp-commerce.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class ApiError extends Error {
  constructor(message, status = 500, code = 'NOTIFICATION_DISPATCH_ERROR') {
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
  const code = error instanceof ApiError ? error.code : 'NOTIFICATION_DISPATCH_ERROR';
  const message = error instanceof ApiError
    ? error.message
    : 'Notifications could not be dispatched.';

  if (!(error instanceof ApiError)) {
    console.error('notification-dispatcher error', error?.name || 'unknown');
  }
  return jsonResponse({ error: true, message, code, status }, status);
}

function requiredEnv(name) {
  const value = Deno.env.get(name);
  if (!value) throw new ApiError(`${name} is not configured.`, 503, '503');
  return value;
}

function createUserClient(authorization) {
  const url = requiredEnv('SUPABASE_URL');
  const key = requiredEnv('SUPABASE_ANON_KEY');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
}

function createServiceRoleClient() {
  const url = requiredEnv('SUPABASE_URL');
  const key = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function authenticate(client, authorization) {
  const token = String(authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new ApiError('Sign in to send notifications.', 401, '28000');
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) {
    throw new ApiError('Sign in to send notifications.', 401, '28000');
  }
  return data.user;
}

async function requireManager(client, businessId) {
  const { data, error } = await client.rpc('has_business_role', {
    target_business_id: businessId,
    allowed_roles: ['owner', 'admin', 'manager'],
  });
  if (error) throw new ApiError(error.message, 400, error.code || '400');
  if (data !== true) {
    throw new ApiError('You cannot send notifications for this workspace.', 403, '42501');
  }
}

async function postEmail(apiKey, from, notification) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [notification.recipient],
        subject: notification.subject || 'Order update',
        text: notification.body,
      }),
      signal: controller.signal,
    });

    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(result?.message || result?.error?.message || 'The email provider rejected the message.');
    }
    return result?.id ?? null;
  } finally {
    clearTimeout(timeout);
  }
}

async function mark(serviceClient, idempotencyKey, status, providerId = null, error = null) {
  const { error: rpcError } = await serviceClient.rpc('whatsapp_commerce_mark_notification', {
    p_idempotency_key: idempotencyKey,
    p_status: status,
    p_provider_message_id: providerId,
    p_error_message: error,
  });
  if (rpcError) throw new ApiError(rpcError.message, 400, rpcError.code || '400');
}

async function getWhatsappContext(serviceClient, conversationId) {
  const { data, error } = await serviceClient.rpc('whatsapp_commerce_send_context', {
    p_conversation_id: conversationId,
  });
  if (error) throw new ApiError(error.message, 400, error.code || '400');
  const context = Array.isArray(data) ? data[0] : data;
  if (!context) {
    throw new ApiError('The WhatsApp conversation is no longer available.', 404, 'PGRST116');
  }
  return context;
}

async function sendWhatsappNotification(serviceClient, notification) {
  if (!notification.conversation_id) {
    await mark(serviceClient, notification.idempotency_key, 'skipped', null, 'No conversation');
    return 'skipped';
  }

  const context = await getWhatsappContext(serviceClient, notification.conversation_id);
  if (context.opted_out) {
    await mark(serviceClient, notification.idempotency_key, 'skipped', null, 'Customer opted out');
    return 'skipped';
  }
  if (context.handoff_active) {
    await mark(serviceClient, notification.idempotency_key, 'skipped', null, 'Human agent is handling this conversation');
    return 'skipped';
  }

  const metadata = notification.metadata && typeof notification.metadata === 'object'
    ? notification.metadata
    : {};
  const graphApiVersion = Deno.env.get('META_GRAPH_API_VERSION') || 'v25.0';
  const templateName = String(metadata.templateName || metadata.template_name || '').trim();
  let providerId;

  if (!context.service_window_open) {
    if (!templateName) {
      throw new ApiError(
        'An approved WhatsApp template is required outside the 24-hour service window.',
        409,
        'TEMPLATE_REQUIRED',
      );
    }

    const components = Array.isArray(metadata.templateComponents || metadata.template_components)
      ? metadata.templateComponents || metadata.template_components
      : [];
    if (components.length > 10) {
      throw new ApiError('Too many template components.', 400, '22023');
    }

    providerId = await sendWhatsappGraphPayload(context, {
      to: context.recipient,
      type: 'template',
      template: {
        name: templateName,
        language: {
          code: String(metadata.templateLanguage || metadata.template_language || 'en').trim() || 'en',
        },
        components,
      },
    }, { graphApiVersion });
  } else {
    providerId = await sendWhatsappCommerceText(
      serviceClient,
      context,
      notification.body,
      {
        graphApiVersion,
        metadata: { source: 'notification_dispatcher', notificationId: notification.id },
      },
    );
  }

  await mark(serviceClient, notification.idempotency_key, 'sent', providerId);
  return 'sent';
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
  if (!businessId) {
    throw new ApiError('A workspace is required.', 400, '22023');
  }
  await requireManager(userClient, businessId);

  const serviceClient = createServiceRoleClient();
  const { data: retried, error: retryError } = await serviceClient.rpc(
    'whatsapp_commerce_retry_notifications',
    { p_business_id: businessId },
  );
  if (retryError) throw new ApiError(retryError.message, 400, retryError.code || '400');

  const { data: notifications, error: loadError } = await serviceClient
    .from('whatsapp_commerce_notifications')
    .select('id, conversation_id, recipient, subject, body, metadata, idempotency_key, channel')
    .eq('business_id', businessId)
    .in('channel', ['email', 'whatsapp'])
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(25);
  if (loadError) throw new ApiError(loadError.message, 400, loadError.code || '400');

  if (!notifications?.length) {
    return { sent: 0, failed: 0, skipped: 0, retried: Number(retried ?? 0), errors: [] };
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const errors = [];
  let emailCredentials = null;

  for (const notification of notifications) {
    try {
      let outcome;
      if (notification.channel === 'whatsapp') {
        outcome = await sendWhatsappNotification(serviceClient, notification);
      } else {
        if (!notification.recipient) {
          await mark(serviceClient, notification.idempotency_key, 'skipped', null, 'No recipient');
          outcome = 'skipped';
        } else {
          if (!emailCredentials) {
            emailCredentials = {
              apiKey: requiredEnv('RESEND_API_KEY'),
              from: requiredEnv('NOTIFICATION_FROM_EMAIL'),
            };
          }
          const providerId = await postEmail(
            emailCredentials.apiKey,
            emailCredentials.from,
            notification,
          );
          await mark(serviceClient, notification.idempotency_key, 'sent', providerId);
          outcome = 'sent';
        }
      }

      if (outcome === 'sent') sent += 1;
      else if (outcome === 'skipped') skipped += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Notification could not be sent.';
      await mark(serviceClient, notification.idempotency_key, 'failed', null, message);
      failed += 1;
      errors.push({ id: notification.id, channel: notification.channel, message });
    }
  }

  return { sent, failed, skipped, retried: Number(retried ?? 0), errors };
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
