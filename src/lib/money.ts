import Decimal from 'decimal.js';
import {
  CURRENCY_REGISTRY,
  type DeliveryMethodCode,
  type FundingMethodCode,
  getCurrency,
} from '../config/platform';
import type { FeeBreakdown, PricingRule } from '../shared/types';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_EVEN,
});

export class FinancialCalculationError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'FinancialCalculationError';
  }
}

export function getCurrencyDecimals(currencyCode: string): number {
  const def = getCurrency(currencyCode);
  if (!def) {
    throw new FinancialCalculationError('UNSUPPORTED_CURRENCY', `Unsupported currency: ${currencyCode}`);
  }
  return def.decimals;
}

/**
 * Converts a decimal string (e.g. "100.50") to integer minor units (e.g. 10050)
 * using decimal.js without IEEE-754 floating-point drift.
 */
export function toMinorUnits(amountInput: string | number, currencyCode: string): number {
  const decimals = getCurrencyDecimals(currencyCode);
  let dec: Decimal;
  try {
    dec = new Decimal(String(amountInput).trim());
  } catch {
    throw new FinancialCalculationError('INVALID_AMOUNT', 'Amount must be a valid decimal number');
  }

  if (!dec.isFinite() || dec.lte(0)) {
    throw new FinancialCalculationError('NON_POSITIVE_AMOUNT', 'Amount must be greater than zero');
  }

  if (dec.decimalPlaces() > decimals) {
    throw new FinancialCalculationError(
      'EXCESSIVE_PRECISION',
      `${currencyCode} supports at most ${decimals} decimal place${decimals === 1 ? '' : 's'}`
    );
  }

  const multiplier = new Decimal(10).pow(decimals);
  const minor = dec.mul(multiplier);

  if (minor.gt(Number.MAX_SAFE_INTEGER)) {
    throw new FinancialCalculationError('AMOUNT_OVERFLOW', 'Amount exceeds maximum supported limit');
  }

  return minor.toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN).toNumber();
}

export function fromMinorUnits(minorUnits: number, currencyCode: string): string {
  const decimals = getCurrencyDecimals(currencyCode);
  const divisor = new Decimal(10).pow(decimals);
  return new Decimal(minorUnits).div(divisor).toFixed(decimals);
}

export function formatMoney(minorUnits: number, currencyCode: string): string {
  const def = CURRENCY_REGISTRY[currencyCode.toUpperCase()];
  if (!def) {
    return `${minorUnits} ${currencyCode}`;
  }
  const value = Number(fromMinorUnits(minorUnits, def.code));
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: def.code,
      minimumFractionDigits: def.decimals,
      maximumFractionDigits: def.decimals,
    }).format(value);
  } catch {
    return `${def.symbol} ${fromMinorUnits(minorUnits, def.code)} ${def.code}`;
  }
}

/**
 * Authoritative fee & conversion calculation using integer minor units and Decimal arithmetic.
 */
export function calculateFeeBreakdown(params: {
  sendCurrency: string;
  receiveCurrency: string;
  amount: string;
  direction: 'send' | 'receive';
  exchangeRate: string; // 1 sendCurrency = X receiveCurrency
  sendCurrencyUsdRate: string; // 1 USD = X sendCurrency (to convert USD pricing rules cleanly)
  pricingRule: PricingRule;
  deliveryMethod: DeliveryMethodCode;
}): FeeBreakdown {
  const sendDef = getCurrency(params.sendCurrency);
  const receiveDef = getCurrency(params.receiveCurrency);
  if (!sendDef || !receiveDef) {
    throw new FinancialCalculationError('UNSUPPORTED_CURRENCY', 'Unsupported currency pair');
  }
  if (sendDef.code === receiveDef.code) {
    throw new FinancialCalculationError('SAME_CURRENCY', 'Source and destination currencies must differ');
  }

  const rateDec = new Decimal(params.exchangeRate);
  const usdToSendDec = new Decimal(params.sendCurrencyUsdRate);
  if (!rateDec.isFinite() || rateDec.lte(0) || !usdToSendDec.isFinite() || usdToSendDec.lte(0)) {
    throw new FinancialCalculationError('INVALID_RATE', 'Exchange rate unavailable or invalid');
  }

  const sendFactor = new Decimal(10).pow(sendDef.decimals);
  const receiveFactor = new Decimal(10).pow(receiveDef.decimals);

  // Convert pricing rule USD parameters into sending currency units
  const fixedFeeSendUnits = new Decimal(params.pricingRule.fixedFeeUsd).mul(usdToSendDec);
  const minFeeSendUnits = new Decimal(params.pricingRule.minFeeUsd).mul(usdToSendDec);
  const maxFeeSendUnits = new Decimal(params.pricingRule.maxFeeUsd).mul(usdToSendDec);
  const pctRate = new Decimal(params.pricingRule.percentageFeeBps).div(10000);

  const computeFeesForSendUnits = (sendUnits: Decimal): { transferFeeUnits: Decimal; fundingFeeUnits: Decimal; totalFeeUnits: Decimal } => {
    // Base transparent transfer fee: fixed component + 0.35% variable, clamped by rule min/max
    const basePct = new Decimal('0.0035');
    let transferFee = fixedFeeSendUnits.add(sendUnits.mul(basePct));
    if (transferFee.lt(minFeeSendUnits)) transferFee = minFeeSendUnits;
    if (transferFee.gt(maxFeeSendUnits)) transferFee = maxFeeSendUnits;

    // Funding-rail surcharge above base bank_transfer bps
    const fundingFee =
      params.pricingRule.fundingMethod === 'bank_transfer'
        ? new Decimal(0)
        : sendUnits.mul(pctRate);

    const transferRounded = transferFee.mul(sendFactor).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN).div(sendFactor);
    const fundingRounded = fundingFee.mul(sendFactor).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN).div(sendFactor);
    return {
      transferFeeUnits: transferRounded,
      fundingFeeUnits: fundingRounded,
      totalFeeUnits: transferRounded.add(fundingRounded),
    };
  };

  let sendAmountMinor: number;
  let receiveAmountMinor: number;
  let transferFeeMinor: number;
  let fundingMethodFeeMinor: number;
  let totalFeeMinor: number;
  let netConvertedMinor: number;

  if (params.direction === 'send') {
    sendAmountMinor = toMinorUnits(params.amount, sendDef.code);
    const sendUnits = new Decimal(sendAmountMinor).div(sendFactor);
    const fees = computeFeesForSendUnits(sendUnits);

    transferFeeMinor = fees.transferFeeUnits.mul(sendFactor).toNumber();
    fundingMethodFeeMinor = fees.fundingFeeUnits.mul(sendFactor).toNumber();
    totalFeeMinor = transferFeeMinor + fundingMethodFeeMinor;

    if (totalFeeMinor >= sendAmountMinor) {
      throw new FinancialCalculationError(
        'AMOUNT_BELOW_FEE',
        `Send amount must exceed the minimum transfer fee of ${formatMoney(totalFeeMinor, sendDef.code)}`
      );
    }

    netConvertedMinor = sendAmountMinor - totalFeeMinor;
    const netSendUnits = new Decimal(netConvertedMinor).div(sendFactor);
    const receiveUnits = netSendUnits.mul(rateDec);
    receiveAmountMinor = receiveUnits
      .mul(receiveFactor)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN)
      .toNumber();
  } else {
    receiveAmountMinor = toMinorUnits(params.amount, receiveDef.code);
    const targetReceiveUnits = new Decimal(receiveAmountMinor).div(receiveFactor);
    const neededNetSendUnits = targetReceiveUnits.div(rateDec);
    // Approximate send units before iterative convergence (2 steps guarantees exactness)
    let estimatedSendUnits = neededNetSendUnits.add(fixedFeeSendUnits).div(new Decimal(1).sub(new Decimal('0.0035').add(pctRate)));
    for (let i = 0; i < 3; i++) {
      const f = computeFeesForSendUnits(estimatedSendUnits);
      estimatedSendUnits = neededNetSendUnits.add(f.totalFeeUnits);
    }

    sendAmountMinor = estimatedSendUnits
      .mul(sendFactor)
      .toDecimalPlaces(0, Decimal.ROUND_CEIL)
      .toNumber();

    const finalSendUnits = new Decimal(sendAmountMinor).div(sendFactor);
    const fees = computeFeesForSendUnits(finalSendUnits);
    transferFeeMinor = fees.transferFeeUnits.mul(sendFactor).toNumber();
    fundingMethodFeeMinor = fees.fundingFeeUnits.mul(sendFactor).toNumber();
    totalFeeMinor = transferFeeMinor + fundingMethodFeeMinor;
    netConvertedMinor = sendAmountMinor - totalFeeMinor;

    // Recompute exact receive amount from net converted minor units so breakdown always reconciles 100%
    receiveAmountMinor = new Decimal(netConvertedMinor)
      .div(sendFactor)
      .mul(rateDec)
      .mul(receiveFactor)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN)
      .toNumber();
  }

  // Enforce currency min/max send limits
  const minLimitMinor = toMinorUnits(sendDef.minSendUnits, sendDef.code);
  const maxLimitMinor = toMinorUnits(sendDef.maxSendUnits, sendDef.code);

  if (sendAmountMinor < minLimitMinor) {
    throw new FinancialCalculationError(
      'BELOW_MINIMUM_LIMIT',
      `Minimum send amount for ${sendDef.code} is ${formatMoney(minLimitMinor, sendDef.code)}`
    );
  }
  if (sendAmountMinor > maxLimitMinor) {
    throw new FinancialCalculationError(
      'ABOVE_MAXIMUM_LIMIT',
      `Maximum send amount per transfer for ${sendDef.code} is ${formatMoney(maxLimitMinor, sendDef.code)}`
    );
  }

  return {
    sendCurrency: sendDef.code,
    receiveCurrency: receiveDef.code,
    sendAmountMinor,
    sendAmountFormatted: formatMoney(sendAmountMinor, sendDef.code),
    transferFeeMinor,
    fundingMethodFeeMinor,
    totalFeeMinor,
    totalFeeFormatted: formatMoney(totalFeeMinor, sendDef.code),
    netConvertedMinor,
    totalPayableMinor: sendAmountMinor,
    totalPayableFormatted: formatMoney(sendAmountMinor, sendDef.code),
    receiveAmountMinor,
    receiveAmountFormatted: formatMoney(receiveAmountMinor, receiveDef.code),
    exchangeRate: rateDec.toFixed(6),
    fundingMethod: params.pricingRule.fundingMethod as FundingMethodCode,
    deliveryMethod: params.deliveryMethod,
    estimatedArrival: params.pricingRule.estimatedDelivery,
  };
}

export function maskAccountIdentifier(raw: string | null | undefined): string {
  if (!raw) return 'Not provided';
  const cleaned = raw.replace(/\s+/g, '');
  if (cleaned.length <= 4) {
    return '••••' + cleaned;
  }
  const visible = cleaned.slice(-4);
  const hiddenLen = Math.min(8, Math.max(4, cleaned.length - 4));
  return '•'.repeat(hiddenLen) + visible;
}
