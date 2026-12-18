import type { Order } from '../src/lib/commerce';
import {
  resolveCanonicalAppOrigin,
  resolveGuestCheckoutFallbackEmail,
} from '../src/lib/domainConfig';
import { dispatchTransactionalEmail } from './emailService';
import { dispatchVerifiedPurchaseCapiEvent } from './metaCapi';
import {
  fetchWithTimeout,
  hasSupabaseServiceRole,
  logWorkerEvent,
  supabaseRestGetOne,
  supabaseRestUpdate,
  supabaseRestUpsert,
  type WorkerEnv,
} from './supabaseAuth';

export function getSslCommerzConfigStatus(env: WorkerEnv): {
  configured: boolean;
  sandbox: boolean;
  baseUrl: string;
} {
  const storeId = (env.SSLCZ_STORE_ID || '').trim();
  const storePasswd = (env.SSLCZ_STORE_PASSWD || '').trim();
  const sandbox = (env.SSLCZ_SANDBOX || 'true').trim().toLowerCase() !== 'false';
  const baseUrl = sandbox
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';

  return {
    configured: Boolean(storeId && storePasswd),
    sandbox,
    baseUrl,
  };
}

export async function initiateSslCommerzSession(params: {
  order: Order;
  appOrigin: string;
  env: WorkerEnv;
}): Promise<
  | { ok: true; gatewayUrl: string; tranId: string }
  | { ok: false; status: number; error: string }
> {
  const { order, appOrigin, env } = params;
  const cfg = getSslCommerzConfigStatus(env);
  if (!cfg.configured) {
    return { ok: false, status: 503, error: 'SSLCommerz credentials are not configured.' };
  }
  if (!hasSupabaseServiceRole(env)) {
    return {
      ok: false,
      status: 503,
      error: 'Database service credentials are required to initialize payment transactions.',
    };
  }

  const origin = appOrigin.replace(/\/+$/, '');
  const tranId = `${order.orderNumber}-${Date.now().toString(36).toUpperCase()}`;

  const form = new URLSearchParams({
    store_id: env.SSLCZ_STORE_ID!.trim(),
    store_passwd: env.SSLCZ_STORE_PASSWD!.trim(),
    total_amount: String(Math.round(order.totalBDT)),
    currency: 'BDT',
    tran_id: tranId,
    success_url: `${origin}/api/payments/sslcommerz/success`,
    fail_url: `${origin}/api/payments/sslcommerz/fail`,
    cancel_url: `${origin}/api/payments/sslcommerz/cancel`,
    ipn_url: `${origin}/api/payments/sslcommerz/ipn`,
    shipping_method: 'Courier',
    product_name: 'DP Fashion Unstitched Three-Piece',
    product_category: 'Fashion Apparel',
    product_profile: 'physical-goods',
    cus_name: order.customerName || 'Guest Customer',
    cus_email: order.customerEmail || resolveGuestCheckoutFallbackEmail(origin, env.APP_URL),
    cus_add1: order.address || 'Dhaka',
    cus_city: order.city || 'Dhaka',
    cus_country: 'Bangladesh',
    cus_phone: order.customerPhone || '01700000000',
    value_a: order.orderNumber,
  });

  let gwPayload: { status?: string; GatewayPageURL?: string; sessionkey?: string; failedreason?: string };
  try {
    const gwRes = await fetchWithTimeout(
      `${cfg.baseUrl}/gwprocess/v4/api.php`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      12000
    );
    gwPayload = (await gwRes.json().catch(() => ({}))) as typeof gwPayload;
    if (!gwRes.ok || !gwPayload.GatewayPageURL) {
      return {
        ok: false,
        status: 502,
        error: gwPayload.failedreason || 'SSLCommerz session initiation failed.',
      };
    }
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Unable to reach SSLCommerz gateway.',
    };
  }

  const nowIso = new Date().toISOString();
  const txPersist = await supabaseRestUpsert({
    table: 'payment_transactions',
    row: {
      id: `ptx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      tran_id: tranId,
      order_id: order.id,
      order_number: order.orderNumber,
      gateway: 'sslcommerz',
      amount_bdt: Math.round(order.totalBDT),
      currency: 'BDT',
      status: 'initiated',
      session_key: gwPayload.sessionkey || null,
      created_at: nowIso,
      updated_at: nowIso,
    },
    env,
  });

  if (!txPersist.ok) {
    logWorkerEvent('error', 'sslcz_tx_persist_failed', {
      orderNumber: order.orderNumber,
      tranId,
      error: txPersist.error,
    });
    return {
      ok: false,
      status: 500,
      error: `Failed to persist payment transaction: ${txPersist.error || 'DB error'}`,
    };
  }

  const orderLink = await supabaseRestUpdate({
    table: 'orders',
    filterQuery: `id=eq.${encodeURIComponent(order.id)}`,
    patch: {
      payment_gateway: 'sslcommerz',
      payment_tx_id: tranId,
      updated_at: nowIso,
    },
    env,
  });

  if (!orderLink.ok) {
    logWorkerEvent('error', 'sslcz_order_link_failed', {
      orderNumber: order.orderNumber,
      tranId,
      error: orderLink.error,
    });
    return {
      ok: false,
      status: 500,
      error: `Failed to link payment transaction to order: ${orderLink.error || 'DB error'}`,
    };
  }

  return {
    ok: true,
    gatewayUrl: gwPayload.GatewayPageURL,
    tranId,
  };
}

function redirectToTrack(appOrigin: string, orderNumber: string | undefined, paymentFlag: string): Response {
  const qs = new URLSearchParams();
  if (orderNumber) qs.set('order', orderNumber);
  qs.set('payment', paymentFlag);
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${appOrigin}/track?${qs.toString()}`,
    },
  });
}

async function extractCallbackParams(request: Request): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const url = new URL(request.url);
  url.searchParams.forEach((v, k) => {
    out[k] = v;
  });
  if (request.method === 'POST') {
    const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
    const raw = await request.text().catch(() => '');
    if (contentType.includes('application/json')) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (v !== undefined && v !== null) out[k] = String(v);
        }
      } catch {
        // Ignore malformed JSON body
      }
    } else if (raw) {
      new URLSearchParams(raw).forEach((v, k) => {
        out[k] = v;
      });
    }
  }
  return out;
}

export async function handleSslCommerzCallback(
  request: Request,
  action: 'success' | 'fail' | 'cancel' | 'ipn',
  env: WorkerEnv
): Promise<Response> {
  const appOrigin = resolveCanonicalAppOrigin(request.url, env.APP_URL);
  if (!hasSupabaseServiceRole(env)) {
    return action === 'ipn'
      ? Response.json({ error: 'Database service credentials unavailable.' }, { status: 503 })
      : redirectToTrack(appOrigin, undefined, 'failed');
  }

  const params = await extractCallbackParams(request);
  const tranId = (params.tran_id || '').trim();
  const valId = (params.val_id || '').trim();
  const isIpn = action === 'ipn';

  if (!tranId) {
    return isIpn
      ? Response.json({ error: 'tran_id is required.' }, { status: 400 })
      : redirectToTrack(appOrigin, undefined, 'failed');
  }

  const txRow = await supabaseRestGetOne(
    'payment_transactions',
    `tran_id=eq.${encodeURIComponent(tranId)}&select=*`,
    env
  );
  if (!txRow) {
    return isIpn
      ? Response.json({ error: 'Payment transaction record not found.' }, { status: 404 })
      : redirectToTrack(appOrigin, undefined, 'failed');
  }

  const txOrderId = String(txRow.order_id || '');
  const orderRow = txOrderId
    ? await supabaseRestGetOne('orders', `id=eq.${encodeURIComponent(txOrderId)}&select=*`, env)
    : null;

  if (!orderRow) {
    return isIpn
      ? Response.json({ error: 'Linked order record not found.' }, { status: 404 })
      : redirectToTrack(appOrigin, undefined, 'failed');
  }

  const orderNumber = String(orderRow.order_number || '');
  if (orderNumber !== String(txRow.order_number || '')) {
    return isIpn
      ? Response.json({ error: 'Order/transaction linkage mismatch.' }, { status: 400 })
      : redirectToTrack(appOrigin, undefined, 'failed');
  }

  const alreadyVerified =
    String(orderRow.payment_verification_status || '') === 'verified' ||
    String(txRow.status || '') === 'validated';

  if (alreadyVerified) {
    if (isIpn) {
      return Response.json({ ok: true, deduplicated: true, orderNumber }, { status: 200 });
    }
    return redirectToTrack(appOrigin, orderNumber, 'success');
  }

  const nowIso = new Date().toISOString();

  if (action === 'fail' || action === 'cancel') {
    const nextTxStatus = action === 'cancel' ? 'cancelled' : 'failed';
    await supabaseRestUpdate({
      table: 'payment_transactions',
      filterQuery: `tran_id=eq.${encodeURIComponent(tranId)}`,
      patch: { status: nextTxStatus, updated_at: nowIso },
      env,
    }).catch(() => undefined);

    await supabaseRestUpdate({
      table: 'orders',
      filterQuery: `id=eq.${encodeURIComponent(txOrderId)}`,
      patch: { payment_verification_status: 'failed', updated_at: nowIso },
      env,
    }).catch(() => undefined);

    if (isIpn) {
      return Response.json({ ok: true, status: nextTxStatus, orderNumber }, { status: 200 });
    }
    return redirectToTrack(appOrigin, orderNumber, action === 'cancel' ? 'cancelled' : 'failed');
  }

  // Validate with SSLCommerz validation API
  const cfg = getSslCommerzConfigStatus(env);
  if (!cfg.configured || !valId) {
    return isIpn
      ? Response.json({ error: 'SSLCommerz validation parameters or credentials missing.' }, { status: 400 })
      : redirectToTrack(appOrigin, orderNumber, 'failed');
  }

  let valData: {
    status?: string;
    tran_id?: string;
    val_id?: string;
    bank_tran_id?: string;
    currency_type?: string;
    amount?: string | number;
  };
  try {
    const valQs = new URLSearchParams({
      val_id: valId,
      store_id: env.SSLCZ_STORE_ID!.trim(),
      store_passwd: env.SSLCZ_STORE_PASSWD!.trim(),
      format: 'json',
    });
    const valRes = await fetchWithTimeout(
      `${cfg.baseUrl}/validator/api/validationserverAPI.php?${valQs.toString()}`,
      { method: 'GET' },
      10000
    );
    valData = (await valRes.json().catch(() => ({}))) as typeof valData;
  } catch (err) {
    return isIpn
      ? Response.json(
          { error: err instanceof Error ? err.message : 'Validation request failed.' },
          { status: 502 }
        )
      : redirectToTrack(appOrigin, orderNumber, 'failed');
  }

  const gwStatus = String(valData.status || '').toUpperCase();
  const isValidStatus = gwStatus === 'VALID' || gwStatus === 'VALIDATED';
  const validatedAmount = Number(valData.amount || 0);
  const txAmount = Number(txRow.amount_bdt || 0);
  const orderAmount = Number(orderRow.total_bdt || 0);

  if (
    !isValidStatus ||
    valData.tran_id !== tranId ||
    String(valData.currency_type || '').toUpperCase() !== 'BDT' ||
    !Number.isFinite(validatedAmount) ||
    Math.abs(validatedAmount - txAmount) > 0.01 ||
    Math.abs(validatedAmount - orderAmount) > 0.01
  ) {
    logWorkerEvent('warn', 'sslcz_validation_mismatch', {
      tranId,
      orderNumber,
      gwStatus,
      validatedAmount,
      txAmount,
      orderAmount,
    });
    return isIpn
      ? Response.json({ error: 'Payment validation response did not match order amount/transaction.' }, { status: 400 })
      : redirectToTrack(appOrigin, orderNumber, 'failed');
  }

  const txPatchRes = await supabaseRestUpdate({
    table: 'payment_transactions',
    filterQuery: `tran_id=eq.${encodeURIComponent(tranId)}`,
    patch: {
      status: 'validated',
      val_id: valData.val_id || valId,
      bank_tran_id: valData.bank_tran_id || null,
      validated_at: nowIso,
      updated_at: nowIso,
    },
    env,
  });

  if (!txPatchRes.ok) {
    return isIpn
      ? Response.json({ error: 'Failed to update payment transaction status.' }, { status: 500 })
      : redirectToTrack(appOrigin, orderNumber, 'failed');
  }

  const nextOrderStatus = orderRow.status === 'pending' ? 'confirmed' : String(orderRow.status || 'confirmed');
  const orderPatchRes = await supabaseRestUpdate({
    table: 'orders',
    filterQuery: `id=eq.${encodeURIComponent(txOrderId)}`,
    patch: {
      payment_verification_status: 'verified',
      status: nextOrderStatus,
      paid_at: nowIso,
      payment_gateway: 'sslcommerz',
      payment_tx_id: tranId,
      payment_reference: valData.bank_tran_id || valData.val_id || valId,
      updated_at: nowIso,
    },
    env,
  });

  if (!orderPatchRes.ok) {
    return isIpn
      ? Response.json({ error: 'Failed to update order payment status.' }, { status: 500 })
      : redirectToTrack(appOrigin, orderNumber, 'failed');
  }

  // Trigger authoritative Purchase CAPI & transactional confirmation email after verified persistence
  await dispatchVerifiedPurchaseCapiEvent(orderRow, env, {
    eventSourceUrl: `${appOrigin}/track?order=${encodeURIComponent(orderNumber)}`,
  }).catch(() => undefined);

  const orderObj: Order = {
    id: txOrderId,
    orderNumber,
    invoiceNumber: typeof orderRow.invoice_number === 'string' ? orderRow.invoice_number : undefined,
    customerUid: typeof orderRow.customer_uid === 'string' ? orderRow.customer_uid : null,
    customerName: String(orderRow.customer_name || ''),
    customerPhone: String(orderRow.customer_phone || ''),
    customerEmail: typeof orderRow.customer_email === 'string' ? orderRow.customer_email : undefined,
    address: String(orderRow.address || ''),
    city: String(orderRow.city || ''),
    shippingZone: orderRow.shipping_zone === 'outside_dhaka' ? 'outside_dhaka' : 'dhaka',
    items: Array.isArray(orderRow.items) ? (orderRow.items as Order['items']) : [],
    subtotalBDT: Number(orderRow.subtotal_bdt || 0),
    discountBDT: Number(orderRow.discount_bdt || 0),
    deliveryFeeBDT: Number(orderRow.delivery_fee_bdt || 0),
    totalBDT: Number(orderRow.total_bdt || 0),
    paymentMethod: String(orderRow.payment_method || 'card') as Order['paymentMethod'],
    paymentVerificationStatus: 'verified',
    paymentTxId: tranId,
    paymentReference: valData.bank_tran_id || valData.val_id || valId,
    status: nextOrderStatus as Order['status'],
    createdAt: String(orderRow.created_at || nowIso),
  };

  await dispatchTransactionalEmail({
    template: 'payment_confirmed',
    order: orderObj,
    env,
    appUrl: appOrigin,
  }).catch(() => undefined);

  if (isIpn) {
    return Response.json({ ok: true, verified: true, orderNumber }, { status: 200 });
  }
  return redirectToTrack(appOrigin, orderNumber, 'success');
}
