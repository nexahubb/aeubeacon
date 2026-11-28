export const PADDLE_CLIENT_TOKEN =
  import.meta.env.VITE_PADDLE_CLIENT_TOKEN || 'test_534b3259cfae6db0215ba12d04e';

export const PADDLE_ENVIRONMENT = 'sandbox' as const;

export const PADDLE_PRICES = {
  growthMonthly: 'pri_01m8gf51zc7dm536zp5r9pqcxw',
  growthAnnual: 'pri_01m8gfcd4q6zgpqskc4hhrj8qj',
  scaleMonthly: 'pri_01m8gffway449b25n374j691w1',
  scaleAnnual: 'pri_01m8gfknws402t5j6zyy3586mj',
} as const;

export type PaidCheckoutPlan = 'growth' | 'scale';
export type BillingCycle = 'monthly' | 'annual';

export function resolvePaddlePriceId(
  plan: 'growth' | 'scale' | 'agency',
  billingCycle: BillingCycle
): string | null {
  if (plan === 'growth') {
    return billingCycle === 'annual' ? PADDLE_PRICES.growthAnnual : PADDLE_PRICES.growthMonthly;
  }
  if (plan === 'scale' || plan === 'agency') {
    return billingCycle === 'annual' ? PADDLE_PRICES.scaleAnnual : PADDLE_PRICES.scaleMonthly;
  }
  return null;
}
