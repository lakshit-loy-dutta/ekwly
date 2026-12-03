// deno-lint-ignore no-import-prefix
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

type PlanId = 'trip_pass_7d' | 'pro_monthly' | 'pro_yearly';

interface PlanSpec {
  amountPaise: number;
  days: number;
}

interface RazorpayNotes {
  user_id?: string;
  plan_type?: string;
  email?: string;
}

interface RazorpayPaymentEntity {
  id?: string;
  order_id?: string;
  status?: string;
  amount?: number;
  currency?: string;
  notes?: RazorpayNotes;
}

interface RazorpayOrderEntity {
  id?: string;
  amount?: number;
  currency?: string;
  notes?: RazorpayNotes;
}

interface RazorpayWebhookEvent {
  event?: string;
  payload?: {
    payment?: { entity?: RazorpayPaymentEntity };
    order?: { entity?: RazorpayOrderEntity };
  };
}

const PLAN_CATALOG: Record<PlanId, PlanSpec> = {
  trip_pass_7d: { amountPaise: 4900, days: 7 },
  pro_monthly: { amountPaise: 9900, days: 30 },
  pro_yearly: { amountPaise: 79900, days: 365 },
};

function isPlanId(val: unknown): val is PlanId {
  return typeof val === 'string' && val in PLAN_CATALOG;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    status,
  });
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** Constant-time HMAC-SHA256 verification */
async function verifyRazorpaySignature(
  rawBody: string,
  signatureHex: string,
  secret: string
): Promise<boolean> {
  const providedBytes = hexToBytes(signatureHex.trim());
  if (!providedBytes) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody)));
  if (mac.length !== providedBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < mac.length; i++) {
    diff |= mac[i] ^ providedBytes[i];
  }
  return diff === 0;
}

async function fetchAuthoritativeOrder(
  orderId: string,
  keyId: string,
  keySecret: string
): Promise<RazorpayOrderEntity | null> {
  if (!keyId || !keySecret) return null;
  const basicAuth = btoa(`${keyId}:${keySecret}`);
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers: { Authorization: `Basic ${basicAuth}` },
  });
  if (!res.ok) {
    console.error(`Razorpay order verification failed (${orderId}): HTTP ${res.status}`);
    return null;
  }
  return (await res.json()) as RazorpayOrderEntity;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '';
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
  const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';

  if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Webhook server misconfigured.' }, 500);
  }

  try {
    const signature = req.headers.get('x-razorpay-signature');
    if (!signature) {
      return jsonResponse({ error: 'Missing webhook signature.' }, 401);
    }

    const rawBody = await req.text();
    const isValid = await verifyRazorpaySignature(rawBody, signature, webhookSecret);
    if (!isValid) {
      return jsonResponse({ error: 'Invalid signature.' }, 401);
    }

    const event = JSON.parse(rawBody) as RazorpayWebhookEvent;
    const eventType = event.event || '';

    if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
      return jsonResponse({ status: 'ignored', event: eventType }, 200);
    }

    const payment = event.payload?.payment?.entity;
    let order = event.payload?.order?.entity;

    if (!payment?.id) {
      return jsonResponse({ error: 'Missing payment entity in webhook payload.' }, 400);
    }
    if (payment.status !== 'captured') {
      return jsonResponse(
        { status: 'ignored_not_captured', paymentStatus: payment.status || 'unknown' },
        200
      );
    }
    if (payment.currency !== 'INR') {
      return jsonResponse({ error: 'Unsupported currency.' }, 400);
    }
    if (!payment.order_id) {
      return jsonResponse({ error: 'Missing server-signed order_id.' }, 400);
    }

    // Never trust client-mutable payment.notes when server-created order.notes are absent
    if (!order?.notes?.user_id || !order?.notes?.plan_type || order.id !== payment.order_id) {
      const fetchedOrder = await fetchAuthoritativeOrder(
        payment.order_id,
        razorpayKeyId,
        razorpayKeySecret
      );
      if (!fetchedOrder) {
        return jsonResponse({ error: 'Could not verify authoritative Razorpay order.' }, 502);
      }
      order = fetchedOrder;
    }

    // Server-created order notes take strict precedence over payment notes
    const notes: RazorpayNotes = {
      ...(payment.notes || {}),
      ...(order.notes || {}),
    };

    const planType = notes.plan_type;
    const userId = notes.user_id?.trim() || '';
    const amountPaise = Number(payment.amount || 0);
    const orderAmountPaise = Number(order.amount || 0);

    if (!isPlanId(planType)) {
      return jsonResponse({ error: 'Invalid or missing plan_type.' }, 400);
    }

    const expectedPlan = PLAN_CATALOG[planType];
    if (amountPaise !== expectedPlan.amountPaise || orderAmountPaise !== expectedPlan.amountPaise) {
      console.error(
        `Amount mismatch for payment ${payment.id}: expected ${expectedPlan.amountPaise}, payment=${amountPaise}, order=${orderAmountPaise}`
      );
      return jsonResponse({ error: 'Payment amount does not match selected plan price.' }, 400);
    }

    if (!userId) {
      return jsonResponse({ error: 'Missing user_id in server order notes.' }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('profiles')
      .select('id, pro_expires_at')
      .eq('id', userId)
      .maybeSingle();

    if (profileErr) {
      console.error('Profile lookup error:', profileErr);
      return jsonResponse({ error: 'Database lookup failed.' }, 500);
    }
    if (!profile) {
      return jsonResponse({ error: 'Matching user profile not found.' }, 404);
    }

    // Atomic idempotency claim via UNIQUE(provider_payment_id) on public.payment_events
    const { error: eventInsertErr } = await supabaseAdmin.from('payment_events').insert({
      provider: 'razorpay',
      provider_payment_id: payment.id,
      provider_order_id: payment.order_id,
      user_id: profile.id,
      plan_id: planType,
      amount_paise: amountPaise,
      currency: payment.currency,
      event_type: eventType,
    });

    if (eventInsertErr) {
      if (eventInsertErr.code === '23505') {
        return jsonResponse({ status: 'duplicate_ignored', paymentId: payment.id }, 200);
      }
      console.error('payment_events insert failed:', eventInsertErr);
      return jsonResponse({ error: 'Could not record payment event.' }, 500);
    }

    const now = new Date();
    const baseDate =
      profile.pro_expires_at && new Date(profile.pro_expires_at) > now
        ? new Date(profile.pro_expires_at)
        : now;
    const newExpiry = new Date(baseDate.getTime() + expectedPlan.days * 24 * 60 * 60 * 1000);

    const { error: updateErr } = await supabaseAdmin
      .from('profiles')
      .update({
        pro_expires_at: newExpiry.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', profile.id);

    if (updateErr) {
      console.error('Profile Pro update failed, rolling back payment_events:', updateErr);
      await supabaseAdmin.from('payment_events').delete().eq('provider_payment_id', payment.id);
      return jsonResponse({ error: 'Failed to activate Pro entitlement.' }, 500);
    }

    return jsonResponse(
      {
        status: 'ok',
        paymentId: payment.id,
        userId: profile.id,
        pro_expires_at: newExpiry.toISOString(),
      },
      200
    );
  } catch (err: unknown) {
    console.error('razorpay-webhook error:', err);
    return jsonResponse({ error: 'Invalid webhook payload.' }, 400);
  }
});
