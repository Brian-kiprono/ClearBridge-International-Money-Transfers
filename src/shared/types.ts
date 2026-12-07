import type { DeliveryMethodCode, FundingMethodCode } from '../config/platform';

export type UserRole = 'customer' | 'support' | 'compliance' | 'admin';
export type AccountType = 'personal' | 'business';
export type AccountStatus = 'active' | 'restricted' | 'suspended';
export type VerificationStatus = 'unverified' | 'demo_pending' | 'demo_verified' | 'requires_provider';

export type TransferStatus =
  | 'draft'
  | 'awaiting_payment'
  | 'payment_processing'
  | 'funds_received'
  | 'compliance_review'
  | 'processing'
  | 'sent_to_payout_provider'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  accountType: AccountType;
  accountStatus: AccountStatus;
  verificationStatus: VerificationStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  country: string;
  preferredLanguage: string;
  preferredCurrency: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface CurrencyAccountBalance {
  id: string;
  userId: string;
  currency: string;
  ledgerAccountId: string;
  balanceMinor: number;
  balanceFormatted: string;
  isSimulated: boolean;
  updatedAt: string;
}

export interface ExchangeRateRecord {
  baseCurrency: string;
  quoteCurrency: string;
  rate: string;
  inverseRate: string;
  providerId: string;
  providerLabel: string;
  isSimulated: boolean;
  isIndicative: boolean;
  fetchedAt: string;
  staleAfterSeconds: number;
  isStale: boolean;
}

export interface PricingRule {
  id: string;
  fundingMethod: FundingMethodCode;
  fixedFeeUsd: string;
  percentageFeeBps: number; // basis points (e.g., 45 = 0.45%)
  minFeeUsd: string;
  maxFeeUsd: string;
  estimatedDelivery: string;
  active: boolean;
}

export interface FeeBreakdown {
  sendCurrency: string;
  receiveCurrency: string;
  sendAmountMinor: number;
  sendAmountFormatted: string;
  transferFeeMinor: number;
  fundingMethodFeeMinor: number;
  totalFeeMinor: number;
  totalFeeFormatted: string;
  netConvertedMinor: number;
  totalPayableMinor: number;
  totalPayableFormatted: string;
  receiveAmountMinor: number;
  receiveAmountFormatted: string;
  exchangeRate: string;
  fundingMethod: FundingMethodCode;
  deliveryMethod: DeliveryMethodCode;
  estimatedArrival: string;
}

export interface TransferQuote {
  id: string;
  userId: string | null;
  sendCurrency: string;
  receiveCurrency: string;
  direction: 'send' | 'receive';
  breakdown: FeeBreakdown;
  rateSource: string;
  isSimulated: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface Recipient {
  id: string;
  userId: string;
  fullName: string;
  nickname: string | null;
  countryCode: string;
  currency: string;
  deliveryMethod: DeliveryMethodCode;
  bankName: string | null;
  maskedIdentifier: string;
  routingCodeMasked: string | null;
  isPreferred: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TransferEvent {
  id: string;
  transferId: string;
  status: TransferStatus;
  title: string;
  description: string;
  actorType: 'system' | 'user' | 'provider' | 'admin';
  providerReference: string | null;
  createdAt: string;
}

export interface TransferRecord {
  id: string;
  reference: string;
  userId: string;
  recipientId: string;
  recipientName: string;
  recipientCountry: string;
  recipientMaskedAccount: string;
  quoteId: string;
  idempotencyKey: string;
  sendCurrency: string;
  receiveCurrency: string;
  sendAmountMinor: number;
  sendAmountFormatted: string;
  totalFeeMinor: number;
  totalFeeFormatted: string;
  receiveAmountMinor: number;
  receiveAmountFormatted: string;
  exchangeRate: string;
  fundingMethod: FundingMethodCode;
  deliveryMethod: DeliveryMethodCode;
  status: TransferStatus;
  isSimulated: boolean;
  providerReference: string | null;
  estimatedArrival: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  events?: TransferEvent[];
}

export interface LedgerEntryRecord {
  id: string;
  journalId: string;
  ledgerAccountId: string;
  accountCode: string;
  accountName: string;
  transferId: string | null;
  currency: string;
  direction: 'debit' | 'credit';
  amountMinor: number;
  amountFormatted: string;
  description: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  category: 'transfer' | 'security' | 'account';
  title: string;
  body: string;
  transferId: string | null;
  readAt: string | null;
  emailStatus: 'not_configured' | 'skipped_preference' | 'sent' | 'failed';
  createdAt: string;
}

export interface NotificationPreferences {
  emailTransfers: boolean;
  emailSecurity: boolean;
  inAppTransfers: boolean;
  inAppAccount: boolean;
}

export interface CorridorConfig {
  id: string;
  sourceCurrency: string;
  destinationCurrency: string;
  destinationCountryCode: string;
  active: boolean;
  minSendMinor: number;
  maxSendMinor: number;
  payoutProvider: string;
  notes: string;
}

export interface ProviderHealthStatus {
  category: 'exchange_rates' | 'payment_collection' | 'payouts' | 'kyc_aml' | 'email' | 'database';
  activeAdapter: string;
  mode: 'demo_simulated' | 'sandbox' | 'live';
  configured: boolean;
  description: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  metadataJson: string;
  createdAt: string;
}
