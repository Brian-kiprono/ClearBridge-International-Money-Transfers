import { describe, expect, it } from 'vitest';
import {
  calculateFeeBreakdown,
  FinancialCalculationError,
  fromMinorUnits,
  maskAccountIdentifier,
  toMinorUnits,
} from '../src/lib/money';
import { CURRENCY_REGISTRY } from '../src/config/platform';
import { DEMO_USD_REFERENCE_RATES } from '../src/config/currencies';
import type { PricingRule } from '../src/shared/types';

const bankTransferRule: PricingRule = {
  id: 'rule-bank',
  fundingMethod: 'bank_transfer',
  fixedFeeUsd: '2.50',
  percentageFeeBps: 0,
  minFeeUsd: '1.50',
  maxFeeUsd: '75.00',
  estimatedDelivery: '1–2 business days',
  active: true,
};

const cardRule: PricingRule = {
  id: 'rule-card',
  fundingMethod: 'debit_card',
  fixedFeeUsd: '2.50',
  percentageFeeBps: 85,
  minFeeUsd: '2.50',
  maxFeeUsd: '150.00',
  estimatedDelivery: 'Under 30 minutes',
  active: true,
};

describe('Decimal-safe minor-unit arithmetic', () => {
  it('converts standard 2-decimal currencies without float drift', () => {
    expect(toMinorUnits('19.99', 'USD')).toBe(1999);
    expect(toMinorUnits('0.10', 'EUR')).toBe(10);
    expect(fromMinorUnits(1999, 'USD')).toBe('19.99');
  });

  it('handles 0-decimal currencies like JPY, KRW, VND, and UGX accurately', () => {
    expect(toMinorUnits('15000', 'JPY')).toBe(15000);
    expect(fromMinorUnits(15000, 'JPY')).toBe('15000');
    expect(toMinorUnits('250000', 'KRW')).toBe(250000);
    expect(fromMinorUnits(250000, 'KRW')).toBe('250000');
    expect(toMinorUnits('500000', 'VND')).toBe(500000);
    expect(() => toMinorUnits('1500.50', 'JPY')).toThrowError(FinancialCalculationError);
  });

  it('handles 3-decimal currencies like KWD, BHD, and OMR accurately', () => {
    expect(toMinorUnits('12.345', 'KWD')).toBe(12345);
    expect(fromMinorUnits(12345, 'KWD')).toBe('12.345');
    expect(toMinorUnits('10.500', 'BHD')).toBe(10500);
    expect(() => toMinorUnits('12.3456', 'KWD')).toThrowError(FinancialCalculationError);
  });

  it('rejects zero, negative, and excessive decimal inputs', () => {
    expect(() => toMinorUnits('0', 'USD')).toThrowError(FinancialCalculationError);
    expect(() => toMinorUnits('-100.00', 'USD')).toThrowError(FinancialCalculationError);
    expect(() => toMinorUnits('12.345', 'USD')).toThrowError(FinancialCalculationError);
    expect(() => toMinorUnits('999999999999999999', 'USD')).toThrowError(FinancialCalculationError);
  });

  it('supports all ISO 4217 Shilling currencies (KES, UGX, TZS, SOS) including sending', () => {
    for (const code of ['KES', 'UGX', 'TZS', 'SOS']) {
      expect(CURRENCY_REGISTRY[code]).toBeDefined();
      expect(Number(DEMO_USD_REFERENCE_RATES[code])).toBeGreaterThan(0);
    }
    expect(CURRENCY_REGISTRY['KES'].supportsSend).toBe(true);
    expect(CURRENCY_REGISTRY['UGX'].supportsSend).toBe(true);
    expect(CURRENCY_REGISTRY['TZS'].supportsSend).toBe(true);

    const kesToUgx = calculateFeeBreakdown({
      sendCurrency: 'KES',
      receiveCurrency: 'UGX',
      amount: '5000.00',
      direction: 'send',
      exchangeRate: '28.659714',
      sendCurrencyUsdRate: '129.450000',
      pricingRule: bankTransferRule,
      deliveryMethod: 'mobile_wallet',
    });
    expect(kesToUgx.netConvertedMinor + kesToUgx.totalFeeMinor).toBe(kesToUgx.sendAmountMinor);
    expect(kesToUgx.receiveAmountMinor).toBeGreaterThan(0);
  });

  it('rejects unsupported currencies and covers 140+ world currencies with demo USD rates', () => {
    expect(() => toMinorUnits('100', 'XYZ')).toThrowError(FinancialCalculationError);
    const codes = Object.keys(CURRENCY_REGISTRY);
    expect(codes.length).toBeGreaterThanOrEqual(140);
    for (const code of codes) {
      expect(Number(DEMO_USD_REFERENCE_RATES[code])).toBeGreaterThan(0);
    }
  });
});

describe('Transparent fee & conversion calculation', () => {
  it('reconciles sendAmount = netConverted + totalFee with zero drift', () => {
    const breakdown = calculateFeeBreakdown({
      sendCurrency: 'USD',
      receiveCurrency: 'KES',
      amount: '1000.00',
      direction: 'send',
      exchangeRate: '129.450000',
      sendCurrencyUsdRate: '1.000000',
      pricingRule: bankTransferRule,
      deliveryMethod: 'mobile_wallet',
    });

    expect(breakdown.sendAmountMinor).toBe(100000);
    expect(breakdown.netConvertedMinor + breakdown.totalFeeMinor).toBe(breakdown.sendAmountMinor);
    // Transfer fee: $2.50 + 0.35% of $1000 ($3.50) = $6.00 (600 cents)
    expect(breakdown.transferFeeMinor).toBe(600);
    expect(breakdown.fundingMethodFeeMinor).toBe(0);
    // Net converted: $994.00 * 129.45 = 128,673.30 KES => 12867330 minor units
    expect(breakdown.receiveAmountMinor).toBe(12867330);
  });

  it('adds funding surcharge transparently for debit card vs bank transfer', () => {
    const bank = calculateFeeBreakdown({
      sendCurrency: 'USD',
      receiveCurrency: 'EUR',
      amount: '500.00',
      direction: 'send',
      exchangeRate: '0.920000',
      sendCurrencyUsdRate: '1.000000',
      pricingRule: bankTransferRule,
      deliveryMethod: 'bank_deposit',
    });
    const card = calculateFeeBreakdown({
      sendCurrency: 'USD',
      receiveCurrency: 'EUR',
      amount: '500.00',
      direction: 'send',
      exchangeRate: '0.920000',
      sendCurrencyUsdRate: '1.000000',
      pricingRule: cardRule,
      deliveryMethod: 'bank_deposit',
    });

    expect(card.totalFeeMinor).toBeGreaterThan(bank.totalFeeMinor);
    expect(card.receiveAmountMinor).toBeLessThan(bank.receiveAmountMinor);
  });

  it('supports receive-target direction and reconciles exact totals', () => {
    const breakdown = calculateFeeBreakdown({
      sendCurrency: 'GBP',
      receiveCurrency: 'EUR',
      amount: '1000.00',
      direction: 'receive',
      exchangeRate: '1.168000',
      sendCurrencyUsdRate: '0.790000',
      pricingRule: bankTransferRule,
      deliveryMethod: 'bank_deposit',
    });

    expect(breakdown.netConvertedMinor + breakdown.totalFeeMinor).toBe(breakdown.sendAmountMinor);
    expect(breakdown.receiveAmountMinor).toBeGreaterThanOrEqual(99990);
  });

  it('enforces currency send limits and same-currency rejection', () => {
    expect(() =>
      calculateFeeBreakdown({
        sendCurrency: 'USD',
        receiveCurrency: 'EUR',
        amount: '5.00',
        direction: 'send',
        exchangeRate: '0.92',
        sendCurrencyUsdRate: '1.0',
        pricingRule: bankTransferRule,
        deliveryMethod: 'bank_deposit',
      })
    ).toThrowError(FinancialCalculationError);

    expect(() =>
      calculateFeeBreakdown({
        sendCurrency: 'USD',
        receiveCurrency: 'USD',
        amount: '100.00',
        direction: 'send',
        exchangeRate: '1.0',
        sendCurrencyUsdRate: '1.0',
        pricingRule: bankTransferRule,
        deliveryMethod: 'bank_deposit',
      })
    ).toThrowError(FinancialCalculationError);
  });

  it('masks sensitive banking identifiers properly', () => {
    expect(maskAccountIdentifier('DE89370400440532013000')).toBe('••••••••3000');
    expect(maskAccountIdentifier('1234')).toBe('••••1234');
  });
});
