import Decimal from 'decimal.js';
import { PLATFORM_CONFIG, getCurrency } from '../../src/config/platform';
import { DEMO_USD_REFERENCE_RATES } from '../../src/config/currencies';
import type { ExchangeRateRecord } from '../../src/shared/types';
import type { ExchangeRateProvider } from './interfaces';

interface CachedRate {
  record: ExchangeRateRecord;
  expiresAtMs: number;
}

const rateCache = new Map<string, CachedRate>();

export class DemoSimulatedExchangeRateProvider implements ExchangeRateProvider {
  readonly id = 'demo-simulated-fx';
  readonly label = 'ClearBridge Simulated Demo Rates';
  readonly isSimulated = true;

  async getRate(baseCurrency: string, quoteCurrency: string): Promise<ExchangeRateRecord> {
    const base = baseCurrency.toUpperCase();
    const quote = quoteCurrency.toUpperCase();
    const baseRateUsd = DEMO_USD_REFERENCE_RATES[base];
    const quoteRateUsd = DEMO_USD_REFERENCE_RATES[quote];

    if (!baseRateUsd || !quoteRateUsd) {
      throw new Error(`No simulated rate configured for pair ${base}/${quote}`);
    }

    const rate = new Decimal(quoteRateUsd).div(new Decimal(baseRateUsd));
    const inverse = new Decimal(1).div(rate);
    const nowIso = new Date().toISOString();

    return {
      baseCurrency: base,
      quoteCurrency: quote,
      rate: rate.toFixed(6),
      inverseRate: inverse.toFixed(6),
      providerId: this.id,
      providerLabel: this.label,
      isSimulated: true,
      isIndicative: true,
      fetchedAt: nowIso,
      staleAfterSeconds: PLATFORM_CONFIG.rateCacheTtlSeconds,
      isStale: false,
    };
  }
}

export class FrankfurterExchangeRateProvider implements ExchangeRateProvider {
  readonly id = 'frankfurter-ecb';
  readonly label = 'Frankfurter (ECB Reference Rates)';
  readonly isSimulated = false;

  async getRate(baseCurrency: string, quoteCurrency: string): Promise<ExchangeRateRecord> {
    const base = baseCurrency.toUpperCase();
    const quote = quoteCurrency.toUpperCase();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    try {
      const url = `https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}&to=${encodeURIComponent(quote)}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Frankfurter returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as { rates?: Record<string, number> };
      const rawRate = data.rates?.[quote];
      if (!rawRate || !Number.isFinite(rawRate)) {
        throw new Error(`Frankfurter does not publish pair ${base}/${quote}`);
      }
      const rateDec = new Decimal(rawRate);
      const inverseDec = new Decimal(1).div(rateDec);
      return {
        baseCurrency: base,
        quoteCurrency: quote,
        rate: rateDec.toFixed(6),
        inverseRate: inverseDec.toFixed(6),
        providerId: this.id,
        providerLabel: this.label,
        isSimulated: false,
        isIndicative: true,
        fetchedAt: new Date().toISOString(),
        staleAfterSeconds: PLATFORM_CONFIG.rateCacheTtlSeconds,
        isStale: false,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function getActiveExchangeRateProvider(): ExchangeRateProvider {
  const mode = (process.env.FX_PROVIDER || 'demo').toLowerCase();
  if (mode === 'frankfurter') {
    return new FrankfurterExchangeRateProvider();
  }
  return new DemoSimulatedExchangeRateProvider();
}

export async function fetchExchangeRateWithCache(
  baseCurrency: string,
  quoteCurrency: string
): Promise<ExchangeRateRecord> {
  const base = baseCurrency.toUpperCase();
  const quote = quoteCurrency.toUpperCase();

  if (!getCurrency(base) || !getCurrency(quote)) {
    throw new Error(`Unsupported currency pair ${base}/${quote}`);
  }

  if (base === quote) {
    return {
      baseCurrency: base,
      quoteCurrency: quote,
      rate: '1.000000',
      inverseRate: '1.000000',
      providerId: 'identity',
      providerLabel: 'Same-Currency Identity',
      isSimulated: (process.env.FX_PROVIDER || 'demo') === 'demo',
      isIndicative: false,
      fetchedAt: new Date().toISOString(),
      staleAfterSeconds: 3600,
      isStale: false,
    };
  }

  const key = `${base}_${quote}`;
  const cached = rateCache.get(key);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.record;
  }

  const primary = getActiveExchangeRateProvider();
  let record: ExchangeRateRecord;
  try {
    record = await primary.getRate(base, quote);
  } catch {
    // Explicit fallback to clearly labeled simulated demo rates if upstream API fails or lacks a corridor
    const fallback = new DemoSimulatedExchangeRateProvider();
    record = await fallback.getRate(base, quote);
    record = {
      ...record,
      providerLabel: `${record.providerLabel} (Fallback)`,
    };
  }

  rateCache.set(key, {
    record,
    expiresAtMs: Date.now() + PLATFORM_CONFIG.rateCacheTtlSeconds * 1000,
  });

  return record;
}
