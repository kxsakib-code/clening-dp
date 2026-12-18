import {
  fetchWithTimeout,
  hasSupabaseServiceRole,
  logWorkerEvent,
  supabaseRestGetOne,
  supabaseRestUpdate,
  type WorkerEnv,
} from './supabaseAuth';

const sentPurchaseOrders = new Set<string>();

export function resetMetaCapiPurchaseDedupeForTest(): void {
  sentPurchaseOrders.clear();
}

const BLOCKED_PURCHASE_VERIFICATION_STATUSES = new Set([
  'awaiting_gateway',
  'failed',
  'refunded',
  'gateway_not_integrated',
  'manual_unverified',
]);

async function sha256Hex(raw: string | undefined): Promise<string | undefined> {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return undefined;
  const bytes = new TextEncoder().encode(clean);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function normalizePhoneForMeta(raw: string | undefined): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('880') && digits.length >= 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

async function resolvePixelCredentials(env: WorkerEnv): Promise<{
  pixelId: string;
  accessToken: string;
  testEventCode?: string;
}> {
  let pixelId = (env.META_PIXEL_ID || '').trim();
  const accessToken = (env.META_CAPI_ACCESS_TOKEN || '').trim();
  const testEventCode = (env.META_TEST_EVENT_CODE || '').trim() || undefined;

  if (!pixelId && hasSupabaseServiceRole(env)) {
    const row = await supabaseRestGetOne('site_settings', 'key=eq.admin_integrations&select=value', env).catch(() => null);
    const val = (row?.value as { tracking?: { metaPixelId?: string } } | undefined)?.tracking;
    if (val?.metaPixelId) {
      pixelId = String(val.metaPixelId).trim();
    }
  }

  return { pixelId, accessToken, testEventCode };
}

async function sendMetaGraphEvent(params: {
  pixelId: string;
  accessToken: string;
  testEventCode?: string;
  eventName: string;
  eventId: string;
  eventSourceUrl?: string;
  valueBDT?: number;
  contentIds?: string[];
  contentName?: string;
  email?: string;
  phone?: string;
  externalId?: string;
  clientIp?: string;
  userAgent?: string;
}): Promise<{ ok: boolean; status: number; body: unknown }> {
  const [emHash, phHash, extHash] = await Promise.all([
    sha256Hex(params.email),
    sha256Hex(normalizePhoneForMeta(params.phone)),
    sha256Hex(params.externalId),
  ]);

  const userData: Record<string, unknown> = {
    ...(emHash ? { em: [emHash] } : {}),
    ...(phHash ? { ph: [phHash] } : {}),
    ...(extHash ? { external_id: [extHash] } : {}),
    ...(params.clientIp && params.clientIp !== 'local' ? { client_ip_address: params.clientIp } : {}),
    ...(params.userAgent ? { client_user_agent: params.userAgent } : {}),
  };

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: params.eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: params.eventId,
        action_source: 'website',
        ...(params.eventSourceUrl ? { event_source_url: params.eventSourceUrl } : {}),
        user_data: userData,
        custom_data: {
          currency: 'BDT',
          ...(typeof params.valueBDT === 'number' ? { value: params.valueBDT } : {}),
          ...(params.contentIds?.length
            ? { content_ids: params.contentIds, content_type: 'product' }
            : {}),
          ...(params.contentName ? { content_name: params.contentName } : {}),
        },
      },
    ],
    ...(params.testEventCode ? { test_event_code: params.testEventCode } : {}),
  };

  const res = await fetchWithTimeout(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(params.pixelId)}/events?access_token=${encodeURIComponent(params.accessToken)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    8000
  );
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

export async function dispatchVerifiedPurchaseCapiEvent(
  orderRow: Record<string, unknown>,
  env: WorkerEnv,
  opts?: { eventSourceUrl?: string; clientIp?: string; userAgent?: string }
): Promise<{ ok: boolean; deduplicated?: boolean; dispatched?: boolean; reason?: string }> {
  const orderNumber = String(orderRow.order_number || '').trim().toUpperCase();
  if (!orderNumber) {
    return { ok: false, reason: 'Missing order_number for Purchase CAPI event.' };
  }

  if (sentPurchaseOrders.has(orderNumber) || Boolean(orderRow.capi_purchase_sent_at)) {
    return { ok: true, deduplicated: true, dispatched: false };
  }

  const creds = await resolvePixelCredentials(env);
  if (!creds.pixelId || !creds.accessToken) {
    return { ok: true, dispatched: false, reason: 'Meta CAPI credentials not configured.' };
  }

  const rawItems = Array.isArray(orderRow.items) ? (orderRow.items as Array<{ productId?: string }>) : [];
  const contentIds = rawItems.map((it) => String(it.productId || '')).filter(Boolean);
  const authoritativeValue = Number(orderRow.total_bdt || 0);

  const metaRes = await sendMetaGraphEvent({
    pixelId: creds.pixelId,
    accessToken: creds.accessToken,
    testEventCode: creds.testEventCode,
    eventName: 'Purchase',
    eventId: `fc-purchase-${orderNumber}`,
    eventSourceUrl: opts?.eventSourceUrl,
    valueBDT: authoritativeValue,
    contentIds,
    email: typeof orderRow.customer_email === 'string' ? orderRow.customer_email : undefined,
    phone: typeof orderRow.customer_phone === 'string' ? orderRow.customer_phone : undefined,
    externalId: typeof orderRow.customer_uid === 'string' ? orderRow.customer_uid : orderNumber,
    clientIp: opts?.clientIp,
    userAgent: opts?.userAgent,
  });

  if (!metaRes.ok) {
    logWorkerEvent('warn', 'meta_capi_dispatch_failed', {
      orderNumber,
      status: metaRes.status,
    });
    return { ok: false, dispatched: false, reason: `Meta CAPI returned ${metaRes.status}` };
  }

  sentPurchaseOrders.add(orderNumber);
  if (hasSupabaseServiceRole(env)) {
    await supabaseRestUpdate({
      table: 'orders',
      filterQuery: `order_number=eq.${encodeURIComponent(orderNumber)}`,
      patch: { capi_purchase_sent_at: new Date().toISOString() },
      env,
    }).catch(() => undefined);
  }

  logWorkerEvent('info', 'meta_capi_purchase_sent', {
    orderNumber,
    valueBDT: authoritativeValue,
  });

  return { ok: true, dispatched: true };
}

export async function handleMetaCapi(request: Request, env: WorkerEnv): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    eventName?: string;
    eventId?: string;
    eventSourceUrl?: string;
    valueBDT?: number;
    orderNumber?: string;
    contentIds?: string[];
    contentName?: string;
    userData?: {
      email?: string;
      phone?: string;
      externalId?: string;
    };
  };

  const eventName = (body.eventName || '').trim();
  if (!eventName) {
    return Response.json({ error: 'eventName is required.' }, { status: 400 });
  }

  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    undefined;
  const userAgent = request.headers.get('User-Agent') || undefined;

  if (eventName === 'Purchase') {
    if (!hasSupabaseServiceRole(env)) {
      return Response.json(
        { error: 'Purchase CAPI verification requires SUPABASE_SERVICE_ROLE_KEY configured.' },
        { status: 503 }
      );
    }

    const orderNumber = (body.orderNumber || '').trim().toUpperCase();
    if (!orderNumber) {
      return Response.json({ error: 'orderNumber is required for Purchase events.' }, { status: 400 });
    }

    const orderRow = await supabaseRestGetOne(
      'orders',
      `order_number=eq.${encodeURIComponent(orderNumber)}&select=*`,
      env
    );
    if (!orderRow) {
      return Response.json({ error: 'Order not found.' }, { status: 404 });
    }

    const orderStatus = String(orderRow.status || 'pending');
    const paymentVerificationStatus = String(orderRow.payment_verification_status || '');
    if (
      orderStatus === 'cancelled' ||
      BLOCKED_PURCHASE_VERIFICATION_STATUSES.has(paymentVerificationStatus)
    ) {
      return Response.json(
        {
          error: `Purchase conversion blocked: order verification status is "${paymentVerificationStatus || orderStatus}".`,
        },
        { status: 400 }
      );
    }

    const result = await dispatchVerifiedPurchaseCapiEvent(orderRow, env, {
      eventSourceUrl: body.eventSourceUrl,
      clientIp,
      userAgent,
    });
    if (!result.ok) {
      return Response.json({ error: result.reason || 'Meta CAPI relay failed.' }, { status: 502 });
    }
    return Response.json(
      {
        ok: true,
        deduplicated: Boolean(result.deduplicated),
        dispatched: Boolean(result.dispatched),
        ...(result.reason ? { reason: result.reason } : {}),
      },
      { status: 200 }
    );
  }

  const creds = await resolvePixelCredentials(env);
  if (!creds.pixelId || !creds.accessToken) {
    return Response.json(
      {
        ok: true,
        dispatched: false,
        reason: 'META_PIXEL_ID or META_CAPI_ACCESS_TOKEN not configured.',
      },
      { status: 200 }
    );
  }

  const eventId = (body.eventId || `fc-${eventName.toLowerCase()}-${Date.now()}`).trim();
  const metaRes = await sendMetaGraphEvent({
    pixelId: creds.pixelId,
    accessToken: creds.accessToken,
    testEventCode: creds.testEventCode,
    eventName,
    eventId,
    eventSourceUrl: body.eventSourceUrl,
    valueBDT: typeof body.valueBDT === 'number' ? body.valueBDT : undefined,
    contentIds: body.contentIds,
    contentName: body.contentName,
    email: body.userData?.email,
    phone: body.userData?.phone,
    externalId: body.userData?.externalId,
    clientIp,
    userAgent,
  });

  if (!metaRes.ok) {
    return Response.json(
      { ok: false, status: metaRes.status, details: metaRes.body },
      { status: 502 }
    );
  }

  return Response.json(
    { ok: true, dispatched: true, eventId, meta: metaRes.body },
    { status: 200 }
  );
}
