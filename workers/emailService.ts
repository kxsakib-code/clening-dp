import {
  resolveCanonicalAppOrigin,
  resolveConfiguredSenderEmail,
} from '../src/lib/domainConfig';
import type { Order } from '../src/lib/commerce';
import {
  fetchWithTimeout,
  hasSupabaseServiceRole,
  logWorkerEvent,
  supabaseRestUpsert,
  type WorkerEnv,
} from './supabaseAuth';

export type EmailTemplateKey =
  | 'order_placed'
  | 'payment_confirmed'
  | 'order_confirmed'
  | 'order_shipped'
  | 'order_delivered'
  | 'order_cancelled';

export interface EmailDispatchResult {
  delivered: boolean;
  status: 'sent' | 'failed' | 'not_configured';
  provider: string;
  providerMessageId?: string;
  attempts: number;
  error?: string;
}

function escapeEmailHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderOrderEmailTemplate(params: {
  template: EmailTemplateKey;
  order: Order;
  appUrl?: string;
}): { subject: string; html: string; text: string } {
  const { template, order, appUrl } = params;
  const trackUrl = appUrl
    ? `${appUrl.replace(/\/+$/, '')}/track?order=${encodeURIComponent(order.orderNumber)}`
    : `/track?order=${encodeURIComponent(order.orderNumber)}`;

  const headingMap: Record<EmailTemplateKey, { subject: string; headline: string; intro: string }> = {
    order_placed: {
      subject: `Order Received — ${order.orderNumber} | DP Fashion`,
      headline: 'Thank you for your retail order at DP Fashion',
      intro: 'We have received your retail order and reserved your three-piece selection in our studio.',
    },
    payment_confirmed: {
      subject: `Payment Confirmed — ${order.orderNumber} | DP Fashion`,
      headline: 'Your online payment is confirmed',
      intro: `Payment for order ${order.orderNumber} has been verified (${order.paymentTxId || order.paymentReference || 'Gateway verified'}).`,
    },
    order_confirmed: {
      subject: `Order Confirmed — ${order.orderNumber} | DP Fashion`,
      headline: 'Your order is confirmed for dispatch preparation',
      intro: 'Our factory dispatch desk has verified and confirmed your order.',
    },
    order_shipped: {
      subject: `Order Shipped — ${order.orderNumber} | DP Fashion`,
      headline: 'Your DP Fashion parcel is on the way',
      intro: `Your order is dispatched toward ${order.city}. Please keep your phone reachable for the courier.`,
    },
    order_delivered: {
      subject: `Order Delivered — ${order.orderNumber} | DP Fashion`,
      headline: 'Your order has been delivered',
      intro: 'We hope you love your DP Fashion three-piece ensemble. Uncut items are eligible for our 3-day exchange policy.',
    },
    order_cancelled: {
      subject: `Order Cancelled — ${order.orderNumber} | DP Fashion`,
      headline: 'Order cancellation notice',
      intro: `Order ${order.orderNumber} has been marked as cancelled. Please contact our support desk if you have any questions.`,
    },
  };

  const meta = headingMap[template];
  const itemRowsHtml = (order.items || [])
    .map(
      (it) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e4df;">${escapeEmailHtml(it.titleEn)} (${escapeEmailHtml(it.variantLabel)}${it.color ? ` · ${escapeEmailHtml(it.color)}` : ''}) × ${it.quantity}</td><td style="padding:8px 0;border-bottom:1px solid #e5e4df;text-align:right;font-family:monospace;">BDT ${Math.round(it.unitPriceBDT * it.quantity).toLocaleString('en-US')}</td></tr>`
    )
    .join('');

  const itemLinesText = (order.items || [])
    .map(
      (it) =>
        `- ${it.titleEn} (${it.variantLabel}${it.color ? ` · ${it.color}` : ''}) x ${it.quantity}: BDT ${Math.round(it.unitPriceBDT * it.quantity).toLocaleString('en-US')}`
    )
    .join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F7F7F4;font-family:Georgia,serif;color:#25282C;">
    <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid rgba(198,161,91,0.35);border-radius:10px;overflow:hidden;">
      <div style="background:#25282C;padding:20px 24px;color:#C6A15B;">
        <div style="font-size:20px;font-weight:bold;letter-spacing:2px;">DP FASHION</div>
        <div style="font-size:12px;color:#F7F7F4;margin-top:4px;">New Digital Point · Order ${escapeEmailHtml(order.orderNumber)}</div>
      </div>
      <div style="padding:24px;font-family:sans-serif;font-size:14px;line-height:1.6;">
        <h2 style="margin-top:0;font-family:Georgia,serif;color:#25282C;">${escapeEmailHtml(meta.headline)}</h2>
        <p>${escapeEmailHtml(meta.intro)}</p>
        <p><strong>Customer:</strong> ${escapeEmailHtml(order.customerName)}<br/>
        <strong>Delivery:</strong> ${escapeEmailHtml(order.address)}, ${escapeEmailHtml(order.city)}<br/>
        <strong>Payment:</strong> ${escapeEmailHtml(order.paymentMethod.toUpperCase())} (${escapeEmailHtml(order.paymentVerificationStatus || 'pending_cod')})</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
          ${itemRowsHtml}
          <tr>
            <td style="padding:10px 0;font-weight:bold;">Total (incl. delivery BDT ${Math.round(order.deliveryFeeBDT)})</td>
            <td style="padding:10px 0;text-align:right;font-weight:bold;font-family:monospace;">BDT ${Math.round(order.totalBDT).toLocaleString('en-US')}</td>
          </tr>
        </table>
        <p><a href="${escapeEmailHtml(trackUrl)}" style="display:inline-block;background:#C6A15B;color:#25282C;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:bold;">Track Order</a></p>
      </div>
    </div>
  </body>
</html>`;

  const text = `${meta.headline}

${meta.intro}

Order #: ${order.orderNumber}
Customer: ${order.customerName} (${order.customerPhone})
Address: ${order.address}, ${order.city}
Payment: ${order.paymentMethod.toUpperCase()} (${order.paymentVerificationStatus || 'pending_cod'})

Items:
${itemLinesText}

Delivery Fee: BDT ${Math.round(order.deliveryFeeBDT)}
Total: BDT ${Math.round(order.totalBDT)}

Track your order: ${trackUrl}
`;

  return { subject: meta.subject, html, text };
}

export function formatResendFromHeader(
  senderName?: string,
  emailFrom?: string
): string | null {
  const fromAddress = resolveConfiguredSenderEmail(emailFrom);
  if (!fromAddress) return null;
  const cleanName = (senderName || 'DP Fashion')
    .replace(/[\r\n<>"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const displayName = cleanName || 'DP Fashion';
  return `${displayName} <${fromAddress}>`;
}

function detectConfiguredProvider(env: WorkerEnv): 'resend' | 'postmark' | 'webhook' | 'unconfigured' {
  if ((env.RESEND_API_KEY || '').trim()) return 'resend';
  if ((env.POSTMARK_SERVER_TOKEN || '').trim()) return 'postmark';
  if ((env.EMAIL_WEBHOOK_URL || '').trim()) return 'webhook';
  return 'unconfigured';
}

async function logEmailAttempt(params: {
  orderNumber?: string;
  template: EmailTemplateKey;
  recipient: string;
  result: EmailDispatchResult;
  env: WorkerEnv;
}) {
  if (!hasSupabaseServiceRole(params.env)) return;
  await supabaseRestUpsert({
    table: 'email_logs',
    row: {
      id: `eml-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      order_number: params.orderNumber || null,
      template: params.template,
      recipient: params.recipient,
      provider: params.result.provider,
      status: params.result.status,
      provider_message_id: params.result.providerMessageId || null,
      attempts: params.result.attempts,
      last_error: params.result.error ? params.result.error.slice(0, 500) : null,
      created_at: new Date().toISOString(),
    },
    env: params.env,
  }).catch(() => undefined);
}

export async function dispatchTransactionalEmail(params: {
  template: EmailTemplateKey;
  order: Order;
  env: WorkerEnv;
  appUrl?: string;
  retries?: number;
}): Promise<EmailDispatchResult> {
  const recipient = (params.order.customerEmail || '').trim();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return {
      delivered: false,
      status: 'not_configured',
      provider: 'no_recipient',
      attempts: 0,
    };
  }

  const provider = detectConfiguredProvider(params.env);
  if (provider === 'unconfigured') {
    const result: EmailDispatchResult = {
      delivered: false,
      status: 'not_configured',
      provider: 'unconfigured',
      attempts: 1,
      error: 'No email provider secret configured (RESEND_API_KEY, POSTMARK_SERVER_TOKEN, or EMAIL_WEBHOOK_URL).',
    };
    await logEmailAttempt({
      orderNumber: params.order.orderNumber,
      template: params.template,
      recipient,
      result,
      env: params.env,
    });
    return result;
  }

  const safeAppUrl = resolveCanonicalAppOrigin(params.appUrl || '', params.env.APP_URL);
  const { subject, html, text } = renderOrderEmailTemplate({
    template: params.template,
    order: params.order,
    appUrl: safeAppUrl,
  });
  const fromHeader = formatResendFromHeader(params.env.EMAIL_SENDER_NAME, params.env.EMAIL_FROM);
  const fromAddress = resolveConfiguredSenderEmail(params.env.EMAIL_FROM);
  if (!fromAddress || !fromHeader) {
    const result: EmailDispatchResult = {
      delivered: false,
      status: 'not_configured',
      provider: 'unconfigured_sender',
      attempts: 1,
      error: 'EMAIL_FROM is not configured with a verified non-placeholder sender address.',
    };
    await logEmailAttempt({
      orderNumber: params.order.orderNumber,
      template: params.template,
      recipient,
      result,
      env: params.env,
    });
    return result;
  }
  const maxRetries = Math.max(0, Math.min(3, params.retries ?? 2));
  let attempts = 0;
  let lastError = '';

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    attempts = attempt + 1;
    try {
      let res: Response;
      if (provider === 'resend') {
        res = await fetchWithTimeout(
          'https://api.resend.com/emails',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${params.env.RESEND_API_KEY!.trim()}`,
            },
            body: JSON.stringify({
              from: fromHeader,
              to: [recipient],
              subject,
              html,
              text,
            }),
          },
          7000
        );
      } else if (provider === 'postmark') {
        res = await fetchWithTimeout(
          'https://api.postmarkapp.com/email',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'X-Postmark-Server-Token': params.env.POSTMARK_SERVER_TOKEN!.trim(),
            },
            body: JSON.stringify({
              From: fromAddress,
              To: recipient,
              Subject: subject,
              HtmlBody: html,
              TextBody: text,
            }),
          },
          7000
        );
      } else {
        const hook = new URL(params.env.EMAIL_WEBHOOK_URL!.trim());
        if (hook.protocol !== 'https:' && hook.protocol !== 'http:') {
          throw new Error('EMAIL_WEBHOOK_URL must be http(s).');
        }
        res = await fetchWithTimeout(
          hook.toString(),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from: fromAddress,
              to: recipient,
              subject,
              html,
              text,
              template: params.template,
              orderNumber: params.order.orderNumber,
            }),
          },
          7000
        );
      }

      if (res.ok) {
        const payload = (await res.json().catch(() => ({}))) as {
          id?: string;
          MessageID?: string;
        };
        const result: EmailDispatchResult = {
          delivered: true,
          status: 'sent',
          provider,
          providerMessageId: payload.id || payload.MessageID,
          attempts,
        };
        logWorkerEvent('info', 'transactional_email_sent', {
          provider,
          template: params.template,
          orderNumber: params.order.orderNumber,
        });
        await logEmailAttempt({
          orderNumber: params.order.orderNumber,
          template: params.template,
          recipient,
          result,
          env: params.env,
        });
        return result;
      }

      lastError = `HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`;
      if (attempt < maxRetries && (res.status === 429 || res.status >= 500)) {
        await new Promise((r) => setTimeout(r, 250 * Math.pow(2, attempt)));
        continue;
      }
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 250 * Math.pow(2, attempt)));
        continue;
      }
      break;
    }
  }

  const failedResult: EmailDispatchResult = {
    delivered: false,
    status: 'failed',
    provider,
    attempts,
    error: lastError || 'Email dispatch failed.',
  };
  logWorkerEvent('warn', 'transactional_email_failed', {
    provider,
    template: params.template,
    orderNumber: params.order.orderNumber,
    error: failedResult.error,
  });
  await logEmailAttempt({
    orderNumber: params.order.orderNumber,
    template: params.template,
    recipient,
    result: failedResult,
    env: params.env,
  });
  return failedResult;
}
