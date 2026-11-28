export interface MappedPaddlePrice {
  plan: 'growth' | 'scale';
  billing_cycle: 'monthly' | 'annual';
  workspacePlan: 'growth' | 'agency';
  promptsPerWeekLimit: number;
  auditPagesLimit: number;
  llmsCount: number;
  monthlyPriceCents: number;
}

export const PADDLE_PRICE_MAP: Record<string, MappedPaddlePrice> = {
  pri_01m8gf51zc7dm536zp5r9pqcxw: {
    plan: 'growth',
    billing_cycle: 'monthly',
    workspacePlan: 'growth',
    promptsPerWeekLimit: 1400,
    auditPagesLimit: 500,
    llmsCount: 8,
    monthlyPriceCents: 4800,
  },
  pri_01m8gfcd4q6zgpqskc4hhrj8qj: {
    plan: 'growth',
    billing_cycle: 'annual',
    workspacePlan: 'growth',
    promptsPerWeekLimit: 1400,
    auditPagesLimit: 500,
    llmsCount: 8,
    monthlyPriceCents: 3800,
  },
  pri_01m8gffway449b25n374j691w1: {
    plan: 'scale',
    billing_cycle: 'monthly',
    workspacePlan: 'agency',
    promptsPerWeekLimit: 8400,
    auditPagesLimit: 2500,
    llmsCount: 8,
    monthlyPriceCents: 14900,
  },
  pri_01m8gfknws402t5j6zyy3586mj: {
    plan: 'scale',
    billing_cycle: 'annual',
    workspacePlan: 'agency',
    promptsPerWeekLimit: 8400,
    auditPagesLimit: 2500,
    llmsCount: 8,
    monthlyPriceCents: 11800,
  },
};

export function parsePaddleSignatureHeader(headerValue: string | null): {
  ts: string;
  signatures: string[];
} | null {
  if (!headerValue) return null;
  let ts = '';
  const signatures: string[] = [];

  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === 'ts' && /^\d{9,15}$/.test(val)) {
      ts = val;
    } else if (key === 'h1' && /^[0-9a-f]{64}$/i.test(val)) {
      signatures.push(val.toLowerCase());
    }
  }

  if (!ts || signatures.length === 0) return null;
  return { ts, signatures };
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPaddleSignature(params: {
  signatureHeader: string | null;
  rawBody: string;
  webhookSecret: string;
  nowSeconds?: number;
  maxAgeSeconds?: number;
}): Promise<boolean> {
  const parsed = parsePaddleSignatureHeader(params.signatureHeader);
  if (!parsed || !params.webhookSecret) return false;

  if (typeof params.maxAgeSeconds === 'number') {
    const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
    const tsNum = Number(parsed.ts);
    if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > params.maxAgeSeconds) {
      return false;
    }
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(params.webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signedPayload = `${parsed.ts}:${params.rawBody}`;
  const macBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(signedPayload));
  const computedHex = Array.from(new Uint8Array(macBuffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

  return parsed.signatures.some((candidate) => timingSafeEqualHex(computedHex, candidate));
}

export function extractPaddlePriceId(data: Record<string, unknown>): string | null {
  const items = Array.isArray(data.items) ? data.items : [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.price_id === 'string' && rec.price_id.trim()) {
      return rec.price_id.trim();
    }
    if (rec.price && typeof rec.price === 'object') {
      const priceObj = rec.price as Record<string, unknown>;
      if (typeof priceObj.id === 'string' && priceObj.id.trim()) {
        return priceObj.id.trim();
      }
    }
  }

  const details = data.details as Record<string, unknown> | undefined;
  const lineItems = Array.isArray(details?.line_items) ? details.line_items : [];
  for (const item of lineItems) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.price_id === 'string' && rec.price_id.trim()) {
      return rec.price_id.trim();
    }
  }

  return null;
}

export function normalizePaddleSubscriptionStatus(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!value || value === 'completed' || value === 'paid' || value === 'billed') {
    return 'active';
  }
  return value;
}
