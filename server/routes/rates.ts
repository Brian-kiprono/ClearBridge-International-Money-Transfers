import crypto from 'node:crypto';
import { Router } from 'express';
import { getAllCurrencies, PLATFORM_CONFIG, type FundingMethodCode } from '../../src/config/platform';
import { calculateFeeBreakdown, FinancialCalculationError } from '../../src/lib/money';
import { QuoteRequestSchema } from '../../src/shared/validation';
import type { FeeBreakdown, PricingRule, TransferQuote } from '../../src/shared/types';
import { getDb } from '../db/client';
import { fetchExchangeRateWithCache } from '../providers/exchangeRates';
import { optionalAuth, type AuthenticatedRequest } from '../middleware/auth';

const router = Router();

function loadPricingRules(): PricingRule[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM pricing_rules WHERE active = 1 ORDER BY percentage_fee_bps ASC`)
    .all() as Array<{
    id: string;
    funding_method: FundingMethodCode;
    fixed_fee_usd: string;
    percentage_fee_bps: number;
    min_fee_usd: string;
    max_fee_usd: string;
    estimated_delivery: string;
    active: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    fundingMethod: r.funding_method,
    fixedFeeUsd: r.fixed_fee_usd,
    percentageFeeBps: r.percentage_fee_bps,
    minFeeUsd: r.min_fee_usd,
    maxFeeUsd: r.max_fee_usd,
    estimatedDelivery: r.estimated_delivery,
    active: Boolean(r.active),
  }));
}

router.get('/currencies', (_req, res) => {
  res.json({
    currencies: getAllCurrencies(),
    appMode: process.env.APP_MODE || 'demo',
  });
});

router.get('/corridors', (_req, res) => {
  const db = getDb();
  const corridors = db.prepare(`SELECT * FROM corridors ORDER BY source_currency, destination_currency`).all();
  res.json({ corridors });
});

router.get('/pricing-rules', (_req, res) => {
  res.json({ pricingRules: loadPricingRules() });
});

router.get('/rates', async (req, res) => {
  const base = String(req.query.base || 'USD').toUpperCase();
  const targetsRaw = String(req.query.targets || 'EUR,GBP,KES,NGN,INR,CAD,ZAR,JPY');
  const targets = targetsRaw
    .split(',')
    .map((t) => t.trim().toUpperCase())
    .filter((t) => t.length === 3 && t !== base)
    .slice(0, 200);

  try {
    const rates = await Promise.all(targets.map((quote) => fetchExchangeRateWithCache(base, quote)));
    res.json({ base, rates });
  } catch (err) {
    res.status(400).json({
      error: {
        code: 'RATE_LOOKUP_FAILED',
        message: err instanceof Error ? err.message : 'Unable to retrieve exchange rates',
      },
    });
  }
});

router.post('/quotes', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = QuoteRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid quote request',
      },
    });
    return;
  }

  const { sendCurrency, receiveCurrency, amount, direction, fundingMethod, deliveryMethod } = parsed.data;
  const rules = loadPricingRules();
  const selectedRule = rules.find((r) => r.fundingMethod === fundingMethod);
  if (!selectedRule) {
    res.status(400).json({
      error: { code: 'FUNDING_METHOD_UNAVAILABLE', message: 'Selected funding method is currently unavailable' },
    });
    return;
  }

  try {
    const [pairRate, usdToSendRate] = await Promise.all([
      fetchExchangeRateWithCache(sendCurrency, receiveCurrency),
      fetchExchangeRateWithCache('USD', sendCurrency),
    ]);

    const breakdown = calculateFeeBreakdown({
      sendCurrency,
      receiveCurrency,
      amount,
      direction,
      exchangeRate: pairRate.rate,
      sendCurrencyUsdRate: usdToSendRate.rate,
      pricingRule: selectedRule,
      deliveryMethod,
    });

    // Compute transparent comparison across all configured active funding methods
    const comparisons: FeeBreakdown[] = rules.map((rule) =>
      calculateFeeBreakdown({
        sendCurrency,
        receiveCurrency,
        amount,
        direction,
        exchangeRate: pairRate.rate,
        sendCurrencyUsdRate: usdToSendRate.rate,
        pricingRule: rule,
        deliveryMethod,
      })
    );

    const db = getDb();
    const quoteId = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PLATFORM_CONFIG.quoteTtlSeconds * 1000).toISOString();

    db.prepare(
      `INSERT INTO transfer_quotes (
         id, user_id, send_currency, receive_currency, direction,
         send_amount_minor, transfer_fee_minor, funding_fee_minor, total_fee_minor,
         net_converted_minor, receive_amount_minor, exchange_rate,
         funding_method, delivery_method, rate_source, is_simulated, expires_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      quoteId,
      req.user?.id ?? null,
      sendCurrency,
      receiveCurrency,
      direction,
      breakdown.sendAmountMinor,
      breakdown.transferFeeMinor,
      breakdown.fundingMethodFeeMinor,
      breakdown.totalFeeMinor,
      breakdown.netConvertedMinor,
      breakdown.receiveAmountMinor,
      breakdown.exchangeRate,
      fundingMethod,
      deliveryMethod,
      pairRate.providerLabel,
      pairRate.isSimulated ? 1 : 0,
      expiresAt,
      now.toISOString()
    );

    const quote: TransferQuote = {
      id: quoteId,
      userId: req.user?.id ?? null,
      sendCurrency,
      receiveCurrency,
      direction,
      breakdown,
      rateSource: pairRate.providerLabel,
      isSimulated: pairRate.isSimulated,
      expiresAt,
      createdAt: now.toISOString(),
    };

    res.status(201).json({ quote, rate: pairRate, comparisons });
  } catch (err) {
    if (err instanceof FinancialCalculationError) {
      res.status(400).json({ error: { code: err.code, message: err.message } });
      return;
    }
    res.status(500).json({
      error: { code: 'QUOTE_ERROR', message: 'Unable to calculate transfer quote right now' },
    });
  }
});

export default router;
