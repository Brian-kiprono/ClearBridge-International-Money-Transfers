import type { ExchangeRateRecord, ProviderHealthStatus, TransferStatus } from '../../src/shared/types';
import type { DeliveryMethodCode, FundingMethodCode } from '../../src/config/platform';

export interface ExchangeRateProvider {
  readonly id: string;
  readonly label: string;
  readonly isSimulated: boolean;
  getRate(baseCurrency: string, quoteCurrency: string): Promise<ExchangeRateRecord>;
}

export interface PaymentCollectionRequest {
  transferId: string;
  userId: string;
  amountMinor: number;
  currency: string;
  fundingMethod: FundingMethodCode;
  paymentToken?: string;
  idempotencyKey: string;
}

export interface PaymentCollectionResult {
  providerReference: string;
  status: 'awaiting_payment' | 'payment_processing' | 'funds_received' | 'failed';
  isSimulated: boolean;
  message: string;
}

export interface PaymentCollectionProvider {
  readonly id: string;
  readonly isSimulated: boolean;
  collectPayment(req: PaymentCollectionRequest): Promise<PaymentCollectionResult>;
}

export interface PayoutRequest {
  transferId: string;
  reference: string;
  amountMinor: number;
  currency: string;
  recipientName: string;
  recipientCountry: string;
  deliveryMethod: DeliveryMethodCode;
}

export interface PayoutResult {
  providerReference: string;
  status: TransferStatus;
  isSimulated: boolean;
  message: string;
}

export interface PayoutProvider {
  readonly id: string;
  readonly isSimulated: boolean;
  initiatePayout(req: PayoutRequest): Promise<PayoutResult>;
}

export interface KycCheckResult {
  providerReference: string;
  outcome: 'demo_verified' | 'requires_manual_review' | 'requires_provider';
  isSimulated: boolean;
  notes: string;
}

export interface IdentityVerificationProvider {
  readonly id: string;
  readonly isSimulated: boolean;
  evaluateUser(userId: string, countryCode: string): Promise<KycCheckResult>;
}

export interface NotificationEmailPayload {
  toEmail: string;
  subject: string;
  bodyText: string;
}

export interface NotificationProvider {
  readonly id: string;
  readonly configured: boolean;
  sendEmail(payload: NotificationEmailPayload): Promise<{ status: 'sent' | 'not_configured' | 'failed'; messageId?: string }>;
}

export interface ProviderRegistryHealth {
  providers: ProviderHealthStatus[];
}
