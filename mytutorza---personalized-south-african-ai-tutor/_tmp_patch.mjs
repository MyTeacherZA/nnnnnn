import fs from 'fs';
let s = fs.readFileSync('server.ts','utf8');
const old = `const PADDLE_PRICES: Record<string, { priceId: string; label: string; price: string; currency: string; cycle: string; note?: string }> = {
  // Plan A ??" Holiday Fever (promo): $19.99/mo for 12 months, then $29.99/mo. Missed month => defaults to $29.99.
  plan_a_usd: { priceId: process.env.PADDLE_PRICE_PLAN_A_USD || process.env.PADDLE_PRICE_MONTHLY_USD || '', label: 'Plan A ??" Holiday Fever', price: '19.99', currency: 'USD', cycle: 'monthly', note: 'First 12 months at $19.99/mo, then $29.99/mo. If any month is skipped or missed, the rate defaults to $29.99/mo.' },
  plan_a_gbp: { priceId: process.env.PADDLE_PRICE_PLAN_A_GBP || process.env.PADDLE_PRICE_MONTHLY_GBP || '', label: 'Plan A ??" Holiday Fever', price: '19.99', currency: 'GBP', cycle: 'monthly', note: 'First 12 months at A?19.99/mo, then A?29.99/mo. If any month is skipped or missed, the rate defaults to A?29.99/mo.' },
  // Plan A revert/standard rate after missed payment
  plan_a_standard_usd: { priceId: process.env.PADDLE_PRICE_STANDARD_USD || '', label: 'Plan A ??" Standard rate', price: '29.99', currency: 'USD', cycle: 'monthly', note: 'Default rate if a promotional month is skipped/missed.' },
  plan_a_standard_gbp: { priceId: process.env.PADDLE_PRICE_STANDARD_GBP || '', label: 'Plan A ??" Standard rate', price: '29.99', currency: 'GBP', cycle: 'monthly', note: 'Default rate if a promotional month is skipped/missed.' },
  // Plan B ??" Holiday Special: $23.99/mo month-to-month
  plan_b_usd: { priceId: process.env.PADDLE_PRICE_PLAN_B_USD || '', label: 'Plan B ??" Holiday Special', price: '23.99', currency: 'USD', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
  plan_b_gbp: { priceId: process.env.PADDLE_PRICE_PLAN_B_GBP || '', label: 'Plan B ??" Holiday Special', price: '23.99', currency: 'GBP', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
};`;
if(!s.includes(old)){ console.log('NOT FOUND'); process.exit(2); }
const neu = `const PADDLE_PRICES: Record<string, { priceId: string; label: string; price: string; currency: string; cycle: string; note?: string }> = {
  // Plan A ? Holiday Fever (promo): $19.99/mo for the first 40 days, then $29.99/mo. Missed month => defaults to $29.99.
  plan_a_usd: { priceId: process.env.PADDLE_PRICE_PLAN_A_USD || process.env.PADDLE_PRICE_MONTHLY_USD || '', label: 'Plan A ? Holiday Fever', price: '19.99', currency: 'USD', cycle: 'monthly', note: 'First 40 days at $19.99/mo, then $29.99/mo. If any month is skipped or missed, the rate defaults to $29.99/mo. Promo may be used once per account.' },
  plan_a_gbp: { priceId: process.env.PADDLE_PRICE_PLAN_A_GBP || process.env.PADDLE_PRICE_MONTHLY_GBP || '', label: 'Plan A ? Holiday Fever', price: '19.99', currency: 'GBP', cycle: 'monthly', note: 'First 40 days at ?19.99/mo, then ?29.99/mo. If any month is skipped or missed, the rate defaults to ?29.99/mo. Promo may be used once per account.' },
  // Plan A revert/standard rate after missed payment / promo window
  plan_a_standard_usd: { priceId: process.env.PADDLE_PRICE_STANDARD_USD || '', label: 'Plan A ? Standard rate', price: '29.99', currency: 'USD', cycle: 'monthly', note: 'Default rate after the 40-day promo window or if a promotional payment is skipped/missed.' },
  plan_a_standard_gbp: { priceId: process.env.PADDLE_PRICE_STANDARD_GBP || '', label: 'Plan A ? Standard rate', price: '29.99', currency: 'GBP', cycle: 'monthly', note: 'Default rate after the 40-day promo window or if a promotional payment is skipped/missed.' },
  // Plan B ? Holiday Special: $23.99/mo month-to-month
  plan_b_usd: { priceId: process.env.PADDLE_PRICE_PLAN_B_USD || '', label: 'Plan B ? Holiday Special', price: '23.99', currency: 'USD', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
  plan_b_gbp: { priceId: process.env.PADDLE_PRICE_PLAN_B_GBP || '', label: 'Plan B ? Holiday Special', price: '23.99', currency: 'GBP', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
};`;
fs.writeFileSync('server.ts', s.replace(old, neu));
console.log('ok');
