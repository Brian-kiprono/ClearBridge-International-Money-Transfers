export type CurrencyAvailability = 'active' | 'indicative_only' | 'disabled';

export interface CurrencyDefinition {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  country: string;
  countryCode: string;
  availability: CurrencyAvailability;
  supportsSend: boolean;
  supportsReceive: boolean;
  minSendUnits: string;
  maxSendUnits: string;
}

export type FundingMethodCode = 'bank_transfer' | 'debit_card' | 'credit_card' | 'mobile_money';
export type DeliveryMethodCode = 'bank_deposit' | 'mobile_wallet' | 'instant_rail';

export interface FundingMethodConfig {
  code: FundingMethodCode;
  label: string;
  description: string;
  estimatedSettlement: string;
  requiresTokenizedCollection: boolean;
}

export interface RecipientFieldRequirement {
  key: 'bankName' | 'accountNumber' | 'routingCode' | 'iban' | 'swiftBic' | 'mobileNumber';
  label: string;
  placeholder: string;
  required: boolean;
  patternHint: string;
}

export interface CountryRecipientProfile {
  countryCode: string;
  countryName: string;
  defaultCurrency: string;
  deliveryMethods: DeliveryMethodCode[];
  fields: RecipientFieldRequirement[];
}

export const PLATFORM_CONFIG = {
  brandName: 'ClearBridge',
  legalEntityDemoNotice: 'ClearBridge Platform (Demonstration Environment)',
  tagline: 'Send money internationally with complete fee and exchange-rate visibility.',
  supportEmail: 'support@clearbridge.example',
  complianceNotice:
    'Demonstration mode active. No real customer funds are accepted, no live banking rails are connected, and all transfers, balances, and KYC checks are simulated.',
  quoteTtlSeconds: 900, // 15 minutes
  rateCacheTtlSeconds: 60,
  statementMaxRows: 1000,
  defaultPaginationLimit: 15,
} as const;

import { CURRENCY_REGISTRY } from './currencies';
export { CURRENCY_REGISTRY };

export const FUNDING_METHODS: Record<FundingMethodCode, FundingMethodConfig> = {
  bank_transfer: {
    code: 'bank_transfer',
    label: 'Bank Transfer (ACH / SEPA / Faster Payments)',
    description: 'Lowest-cost rail funded from your linked bank account.',
    estimatedSettlement: '1–2 business days',
    requiresTokenizedCollection: false,
  },
  debit_card: {
    code: 'debit_card',
    label: 'Debit Card',
    description: 'Instant funding via tokenized payment-provider collection.',
    estimatedSettlement: 'Minutes to 4 hours',
    requiresTokenizedCollection: true,
  },
  credit_card: {
    code: 'credit_card',
    label: 'Credit Card',
    description: 'Card-network funding subject to higher processing cost.',
    estimatedSettlement: 'Minutes to 4 hours',
    requiresTokenizedCollection: true,
  },
  mobile_money: {
    code: 'mobile_money',
    label: 'Mobile Money Wallet',
    description: 'Local mobile wallet collection where corridor is enabled.',
    estimatedSettlement: 'Under 30 minutes',
    requiresTokenizedCollection: true,
  },
};

export const COUNTRY_RECIPIENT_PROFILES: Record<string, CountryRecipientProfile> = {
  GB: {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    defaultCurrency: 'GBP',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'Barclays / Monzo / HSBC',
        required: true,
        patternHint: 'Official UK bank institution name',
      },
      {
        key: 'routingCode',
        label: 'UK Sort Code (6 digits)',
        placeholder: '20-00-00',
        required: true,
        patternHint: '6 digits (e.g. 20-00-00 or 200000)',
      },
      {
        key: 'accountNumber',
        label: 'Account Number (8 digits)',
        placeholder: '12345678',
        required: true,
        patternHint: '8-digit UK bank account number',
      },
    ],
  },
  DE: {
    countryCode: 'DE',
    countryName: 'Eurozone (SEPA)',
    defaultCurrency: 'EUR',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'Deutsche Bank / N26',
        required: true,
        patternHint: 'SEPA participating bank',
      },
      {
        key: 'iban',
        label: 'IBAN',
        placeholder: 'DE89 3704 0044 0532 0130 00',
        required: true,
        patternHint: '15–34 alphanumeric characters',
      },
      {
        key: 'swiftBic',
        label: 'BIC / SWIFT (Optional)',
        placeholder: 'COBADEFFXXX',
        required: false,
        patternHint: '8 or 11 characters',
      },
    ],
  },
  US: {
    countryCode: 'US',
    countryName: 'United States',
    defaultCurrency: 'USD',
    deliveryMethods: ['bank_deposit'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'Chase / Bank of America',
        required: true,
        patternHint: 'US depository institution',
      },
      {
        key: 'routingCode',
        label: 'ABA Routing Number (9 digits)',
        placeholder: '021000021',
        required: true,
        patternHint: '9-digit ACH routing number',
      },
      {
        key: 'accountNumber',
        label: 'Account Number',
        placeholder: '000123456789',
        required: true,
        patternHint: '4–17 digits',
      },
    ],
  },
  KE: {
    countryCode: 'KE',
    countryName: 'Kenya',
    defaultCurrency: 'KES',
    deliveryMethods: ['mobile_wallet', 'bank_deposit'],
    fields: [
      {
        key: 'mobileNumber',
        label: 'M-Pesa / Mobile Number',
        placeholder: '+254712345678',
        required: false,
        patternHint: 'E.164 Kenyan mobile number for mobile wallet delivery',
      },
      {
        key: 'bankName',
        label: 'Bank Name (for Bank Deposit)',
        placeholder: 'Equity Bank / KCB',
        required: false,
        patternHint: 'Required for bank deposit delivery',
      },
      {
        key: 'accountNumber',
        label: 'Bank Account Number',
        placeholder: '011000123456',
        required: false,
        patternHint: 'Required for bank deposit delivery',
      },
    ],
  },
  NG: {
    countryCode: 'NG',
    countryName: 'Nigeria',
    defaultCurrency: 'NGN',
    deliveryMethods: ['bank_deposit'],
    fields: [
      {
        key: 'bankName',
        label: 'Nigerian Bank Name',
        placeholder: 'GTBank / Zenith Bank / Access',
        required: true,
        patternHint: 'CBN-licensed commercial bank',
      },
      {
        key: 'accountNumber',
        label: 'NUBAN Account Number (10 digits)',
        placeholder: '0123456789',
        required: true,
        patternHint: '10-digit NUBAN identifier',
      },
    ],
  },
  IN: {
    countryCode: 'IN',
    countryName: 'India',
    defaultCurrency: 'INR',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'HDFC Bank / ICICI / SBI',
        required: true,
        patternHint: 'Indian scheduled bank',
      },
      {
        key: 'routingCode',
        label: 'IFSC Code (11 characters)',
        placeholder: 'HDFC0000001',
        required: true,
        patternHint: '4 letters + 0 + 6 alphanumeric',
      },
      {
        key: 'accountNumber',
        label: 'Account Number',
        placeholder: '50100012345678',
        required: true,
        patternHint: '9–18 digits',
      },
    ],
  },
  CA: {
    countryCode: 'CA',
    countryName: 'Canada',
    defaultCurrency: 'CAD',
    deliveryMethods: ['bank_deposit'],
    fields: [
      {
        key: 'bankName',
        label: 'Financial Institution',
        placeholder: 'RBC / TD / Scotiabank',
        required: true,
        patternHint: 'Canadian bank name',
      },
      {
        key: 'routingCode',
        label: 'Institution & Transit Number',
        placeholder: '003-00012',
        required: true,
        patternHint: '3-digit institution + 5-digit transit',
      },
      {
        key: 'accountNumber',
        label: 'Account Number',
        placeholder: '1234567',
        required: true,
        patternHint: '7–12 digits',
      },
    ],
  },
  ZA: {
    countryCode: 'ZA',
    countryName: 'South Africa',
    defaultCurrency: 'ZAR',
    deliveryMethods: ['bank_deposit'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'FNB / Standard Bank / Capitec',
        required: true,
        patternHint: 'South African bank',
      },
      {
        key: 'routingCode',
        label: 'Universal Branch Code (6 digits)',
        placeholder: '250655',
        required: true,
        patternHint: '6 digits',
      },
      {
        key: 'accountNumber',
        label: 'Account Number',
        placeholder: '62000123456',
        required: true,
        patternHint: '7–11 digits',
      },
    ],
  },
  UG: {
    countryCode: 'UG',
    countryName: 'Uganda',
    defaultCurrency: 'UGX',
    deliveryMethods: ['mobile_wallet', 'bank_deposit'],
    fields: [
      {
        key: 'mobileNumber',
        label: 'Mobile Money Number',
        placeholder: '+256772123456',
        required: false,
        patternHint: 'MTN / Airtel Uganda number',
      },
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'Stanbic Uganda',
        required: false,
        patternHint: 'Optional if using mobile wallet',
      },
      {
        key: 'accountNumber',
        label: 'Account Number',
        placeholder: '9030001234567',
        required: false,
        patternHint: 'Optional if using mobile wallet',
      },
    ],
  },
  TZ: {
    countryCode: 'TZ',
    countryName: 'Tanzania',
    defaultCurrency: 'TZS',
    deliveryMethods: ['mobile_wallet', 'bank_deposit'],
    fields: [
      {
        key: 'mobileNumber',
        label: 'Mobile Wallet Number',
        placeholder: '+255712345678',
        required: false,
        patternHint: 'M-Pesa / Tigo Pesa TZ',
      },
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'CRDB / NMB',
        required: false,
        patternHint: 'Optional if using mobile wallet',
      },
      {
        key: 'accountNumber',
        label: 'Account Number',
        placeholder: '0150001234567',
        required: false,
        patternHint: 'Optional if using mobile wallet',
      },
    ],
  },
  AU: {
    countryCode: 'AU',
    countryName: 'Australia',
    defaultCurrency: 'AUD',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'Commonwealth Bank / ANZ',
        required: true,
        patternHint: 'Australian bank',
      },
      {
        key: 'routingCode',
        label: 'BSB Code (6 digits)',
        placeholder: '062-000',
        required: true,
        patternHint: '6 digits',
      },
      {
        key: 'accountNumber',
        label: 'Account Number',
        placeholder: '12345678',
        required: true,
        patternHint: '6–9 digits',
      },
    ],
  },
  CH: {
    countryCode: 'CH',
    countryName: 'Switzerland',
    defaultCurrency: 'CHF',
    deliveryMethods: ['bank_deposit'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'UBS / ZKB',
        required: true,
        patternHint: 'Swiss financial institution',
      },
      {
        key: 'iban',
        label: 'Swiss IBAN',
        placeholder: 'CH93 0076 2011 6238 5295 7',
        required: true,
        patternHint: '21 characters starting with CH',
      },
    ],
  },
  JP: {
    countryCode: 'JP',
    countryName: 'Japan',
    defaultCurrency: 'JPY',
    deliveryMethods: ['bank_deposit'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank & Branch Name',
        placeholder: 'MUFG Bank - Shibuya Branch',
        required: true,
        patternHint: 'Japanese bank and branch',
      },
      {
        key: 'routingCode',
        label: 'Zengin Bank/Branch Code',
        placeholder: '0005-135',
        required: true,
        patternHint: '4-digit bank + 3-digit branch',
      },
      {
        key: 'accountNumber',
        label: 'Account Number (7 digits)',
        placeholder: '1234567',
        required: true,
        patternHint: '7-digit Futsu account number',
      },
    ],
  },
  AE: {
    countryCode: 'AE',
    countryName: 'United Arab Emirates',
    defaultCurrency: 'AED',
    deliveryMethods: ['bank_deposit'],
    fields: [
      {
        key: 'bankName',
        label: 'Bank Name',
        placeholder: 'Emirates NBD / FAB',
        required: true,
        patternHint: 'UAE licensed bank',
      },
      {
        key: 'iban',
        label: 'UAE IBAN',
        placeholder: 'AE07 0331 2345 6789 0123 456',
        required: true,
        patternHint: '23 characters starting with AE',
      },
    ],
  },
  MX: {
    countryCode: 'MX',
    countryName: 'Mexico',
    defaultCurrency: 'MXN',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'BBVA México / Banorte', required: true, patternHint: 'Mexican bank' },
      { key: 'accountNumber', label: 'CLABE (18 digits)', placeholder: '012180001234567891', required: true, patternHint: '18-digit SPEI CLABE' },
    ],
  },
  BR: {
    countryCode: 'BR',
    countryName: 'Brazil',
    defaultCurrency: 'BRL',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'Itaú / Nubank / Banco do Brasil', required: true, patternHint: 'Brazilian bank' },
      { key: 'routingCode', label: 'Bank & Branch Code', placeholder: '341-0001', required: true, patternHint: 'COMPE code + Agência' },
      { key: 'accountNumber', label: 'Account / PIX Key', placeholder: '1234567-8', required: true, patternHint: 'Conta Corrente or PIX key' },
    ],
  },
  SG: {
    countryCode: 'SG',
    countryName: 'Singapore',
    defaultCurrency: 'SGD',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'DBS / OCBC / UOB', required: true, patternHint: 'FAST participating bank' },
      { key: 'accountNumber', label: 'Account Number', placeholder: '123-456789-0', required: true, patternHint: '7–14 digits' },
    ],
  },
  HK: {
    countryCode: 'HK',
    countryName: 'Hong Kong',
    defaultCurrency: 'HKD',
    deliveryMethods: ['bank_deposit', 'instant_rail'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'HSBC HK / Hang Seng', required: true, patternHint: 'FPS participating bank' },
      { key: 'routingCode', label: 'Clearing Code (3 digits)', placeholder: '004', required: true, patternHint: '3-digit HK clearing code' },
      { key: 'accountNumber', label: 'Account Number', placeholder: '123456789012', required: true, patternHint: '6–12 digits' },
    ],
  },
  GH: {
    countryCode: 'GH',
    countryName: 'Ghana',
    defaultCurrency: 'GHS',
    deliveryMethods: ['mobile_wallet', 'bank_deposit'],
    fields: [
      { key: 'mobileNumber', label: 'MTN / Telecel Mobile Money', placeholder: '+233241234567', required: false, patternHint: 'Ghana mobile wallet number' },
      { key: 'bankName', label: 'Bank Name', placeholder: 'Ecobank / GCB Bank', required: false, patternHint: 'Optional for bank deposit' },
      { key: 'accountNumber', label: 'Account Number', placeholder: '1441000123456', required: false, patternHint: 'Optional for bank deposit' },
    ],
  },
  RW: {
    countryCode: 'RW',
    countryName: 'Rwanda',
    defaultCurrency: 'RWF',
    deliveryMethods: ['mobile_wallet', 'bank_deposit'],
    fields: [
      { key: 'mobileNumber', label: 'MTN MoMo / Airtel Money', placeholder: '+250788123456', required: false, patternHint: 'Rwanda mobile wallet' },
      { key: 'bankName', label: 'Bank Name', placeholder: 'Bank of Kigali', required: false, patternHint: 'Optional for bank deposit' },
      { key: 'accountNumber', label: 'Account Number', placeholder: '000400123456', required: false, patternHint: 'Optional for bank deposit' },
    ],
  },
  PH: {
    countryCode: 'PH',
    countryName: 'Philippines',
    defaultCurrency: 'PHP',
    deliveryMethods: ['bank_deposit', 'mobile_wallet'],
    fields: [
      { key: 'bankName', label: 'Bank / E-Wallet', placeholder: 'BDO / BPI / GCash', required: true, patternHint: 'InstaPay / PESONet participant' },
      { key: 'accountNumber', label: 'Account / Wallet Number', placeholder: '001234567890', required: true, patternHint: '10–16 digits' },
    ],
  },
  SA: {
    countryCode: 'SA',
    countryName: 'Saudi Arabia',
    defaultCurrency: 'SAR',
    deliveryMethods: ['bank_deposit'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'Al Rajhi / SNB', required: true, patternHint: 'Saudi bank' },
      { key: 'iban', label: 'Saudi IBAN', placeholder: 'SA03 8000 0000 6080 1016 7519', required: true, patternHint: '24 characters starting with SA' },
    ],
  },
  PL: {
    countryCode: 'PL',
    countryName: 'Poland',
    defaultCurrency: 'PLN',
    deliveryMethods: ['bank_deposit'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'PKO BP / mBank', required: true, patternHint: 'Polish bank' },
      { key: 'iban', label: 'Polish IBAN', placeholder: 'PL61 1090 1014 0000 0712 1981 2874', required: true, patternHint: '28 characters starting with PL' },
    ],
  },
  SE: {
    countryCode: 'SE',
    countryName: 'Sweden',
    defaultCurrency: 'SEK',
    deliveryMethods: ['bank_deposit'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'SEB / Swedbank / Handelsbanken', required: true, patternHint: 'Swedish bank' },
      { key: 'iban', label: 'Swedish IBAN', placeholder: 'SE45 5000 0000 0583 9825 7466', required: true, patternHint: '24 characters starting with SE' },
    ],
  },
  NZ: {
    countryCode: 'NZ',
    countryName: 'New Zealand',
    defaultCurrency: 'NZD',
    deliveryMethods: ['bank_deposit'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'ANZ NZ / ASB', required: true, patternHint: 'New Zealand bank' },
      { key: 'accountNumber', label: 'Account Number (15–16 digits)', placeholder: '01-0123-0123456-00', required: true, patternHint: 'Bank-Branch-Account-Suffix' },
    ],
  },
};

export function getCurrency(code: string): CurrencyDefinition | undefined {
  return CURRENCY_REGISTRY[code.toUpperCase()];
}

export function getAllCurrencies(): CurrencyDefinition[] {
  return Object.values(CURRENCY_REGISTRY);
}

export function getCountryRecipientProfile(countryCode: string): CountryRecipientProfile {
  const upper = countryCode.toUpperCase();
  if (COUNTRY_RECIPIENT_PROFILES[upper]) {
    return COUNTRY_RECIPIENT_PROFILES[upper];
  }
  const currencyMatch = getAllCurrencies().find((c) => c.countryCode === upper);
  return {
    countryCode: upper,
    countryName: currencyMatch?.country || upper,
    defaultCurrency: currencyMatch?.code || 'USD',
    deliveryMethods: ['bank_deposit'],
    fields: [
      { key: 'bankName', label: 'Bank Name', placeholder: 'Beneficiary bank name', required: true, patternHint: 'Local or SWIFT bank' },
      { key: 'accountNumber', label: 'Account Number / IBAN', placeholder: 'Account or IBAN', required: true, patternHint: 'Beneficiary account identifier' },
      { key: 'swiftBic', label: 'SWIFT / BIC Code', placeholder: 'ABCDEFGHXXX', required: false, patternHint: '8 or 11 characters' },
    ],
  };
}

export function getRecipientCountryOptions(): Array<{
  countryCode: string;
  countryName: string;
  defaultCurrency: string;
}> {
  const seen = new Set<string>();
  const options: Array<{ countryCode: string; countryName: string; defaultCurrency: string }> = [];

  for (const prof of Object.values(COUNTRY_RECIPIENT_PROFILES)) {
    seen.add(prof.countryCode);
    options.push({
      countryCode: prof.countryCode,
      countryName: prof.countryName,
      defaultCurrency: prof.defaultCurrency,
    });
  }

  for (const cur of getAllCurrencies()) {
    if (!seen.has(cur.countryCode)) {
      seen.add(cur.countryCode);
      options.push({
        countryCode: cur.countryCode,
        countryName: cur.country,
        defaultCurrency: cur.code,
      });
    }
  }

  return options;
}
