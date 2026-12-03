// deno-lint-ignore no-import-prefix
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

type PlanId = 'trip_pass_7d' | 'pro_monthly' | 'pro_yearly';

interface PlanSpec {
  amountPaise: number;
  days: number;
  name: string;
}

interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
}

const PLAN_CATALOG: Record<PlanId, PlanSpec> = {
  trip_pass_7d: {
    amountPaise: 4900,
    days: 7,
    name: '7-Day Vacation Pass',
  },
  pro_monthly: {
    amountPaise: 9900,
    days: 30,
    name: 'Ekwly Pro Monthly',
  },
  pro_yearly: {
    amountPaise: 79900,
    days: 365,
    name: 'Ekwly Pro Annual',
  },
};

const EXACT_ALLOWED_ORIGINS = new Set([
  'https://lakshit-loy-dutta.github.io',
  'https://localhost',
  'capacitor://localhost',
]);

function resolveAllowedOrigin(req: Request): string {
  const origin = req.headers.get('Origin') || '';
  if (
    EXACT_ALLOWED_ORIGINS.has(origin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
    return origin;
  }
  return 'https://lakshit-loy-dutta.github.io';
}

function buildCorsHeaders(req: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(req: Request, body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json',
    },
    status,
  });
}

function isPlanId(val: unknown): val is PlanId {
  return typeof val === 'string' && val in PLAN_CATALOG;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method Not Allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
  const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';

  if (!supabaseUrl || !supabaseAnonKey || !razorpayKeyId || !razorpayKeySecret) {
    return jsonResponse(req, { error: 'Payment gateway is not configured on the server.' }, 503);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return jsonResponse(req, { error: 'Sign in required to purchase Ekwly Pro.' }, 401);
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await supabaseUserClient.auth.getUser(token);

    if (userError || !user) {
      return jsonResponse(req, { error: 'Invalid or expired session.' }, 401);
    }
    if (user.is_anonymous) {
      return jsonResponse(
        req,
        { error: 'Please link a Google or Email account before upgrading to Pro.' },
        403
      );
    }

    const body = (await req.json()) as { planId?: unknown };
    if (!isPlanId(body.planId)) {
      return jsonResponse(req, { error: 'Invalid subscription plan selected.' }, 400);
    }

    const plan = PLAN_CATALOG[body.planId];
    // Razorpay receipt field max length is 40 chars
    const receipt = `ekw_${user.id.slice(0, 8)}_${Date.now().toString(36)}`.slice(0, 40);
    const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);

    const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      signal: req.signal,
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: plan.amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          user_id: user.id,
          email: user.email || '',
          plan_type: body.planId,
        },
      }),
    });

    if (!orderRes.ok) {
      const errBody = await orderRes.text();
      console.error('Razorpay order creation failed:', orderRes.status, errBody);
      return jsonResponse(
        req,
        { error: 'Could not initialize payment order. Please try again.' },
        502
      );
    }

    const order = (await orderRes.json()) as RazorpayOrderResponse;
    return jsonResponse(
      req,
      {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: razorpayKeyId,
        planId: body.planId,
      },
      200
    );
  } catch (err: unknown) {
    console.error('create-razorpay-order error:', err);
    return jsonResponse(req, { error: 'Unexpected error initializing checkout.' }, 500);
  }
});
