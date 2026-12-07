import crypto from 'node:crypto';
import type {
  IdentityVerificationProvider,
  KycCheckResult,
  NotificationEmailPayload,
  NotificationProvider,
  PaymentCollectionProvider,
  PaymentCollectionRequest,
  PaymentCollectionResult,
  PayoutProvider,
  PayoutRequest,
  PayoutResult,
} from './interfaces';
import type { ProviderHealthStatus } from '../../src/shared/types';

export class DemoPaymentCollectionProvider implements PaymentCollectionProvider {
  readonly id = 'demo-payment-collector';
  readonly isSimulated = true;

  async collectPayment(req: PaymentCollectionRequest): Promise<PaymentCollectionResult> {
    const ref = `SIM-PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    return {
      providerReference: ref,
      status: 'funds_received',
      isSimulated: true,
      message: `Simulated ${req.fundingMethod} funding recorded (no real funds collected).`,
    };
  }
}

export class DemoPayoutProvider implements PayoutProvider {
  readonly id = 'demo-payout-rail';
  readonly isSimulated = true;

  async initiatePayout(req: PayoutRequest): Promise<PayoutResult> {
    const ref = `SIM-OUT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    return {
      providerReference: ref,
      status: 'sent_to_payout_provider',
      isSimulated: true,
      message: `Simulated payout queued for ${req.recipientCountry} via ${req.deliveryMethod}.`,
    };
  }
}

export class DemoKycProvider implements IdentityVerificationProvider {
  readonly id = 'demo-kyc-screening';
  readonly isSimulated = true;

  async evaluateUser(_userId: string, _countryCode: string): Promise<KycCheckResult> {
    return {
      providerReference: `SIM-KYC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      outcome: 'demo_verified',
      isSimulated: true,
      notes: 'Simulated demo verification status. Real KYC/AML requires Sumsub, Onfido, or Persona.',
    };
  }
}

export class DemoNotificationProvider implements NotificationProvider {
  readonly id = 'demo-email-notifier';
  readonly configured = false;

  async sendEmail(_payload: NotificationEmailPayload): Promise<{ status: 'sent' | 'not_configured' | 'failed'; messageId?: string }> {
    // Honest behavior: never claim an email was sent when no real email provider is configured
    return { status: 'not_configured' };
  }
}

export function getPaymentCollectionProvider(): PaymentCollectionProvider {
  return new DemoPaymentCollectionProvider();
}

export function getPayoutProvider(): PayoutProvider {
  return new DemoPayoutProvider();
}

export function getKycProvider(): IdentityVerificationProvider {
  return new DemoKycProvider();
}

export function getNotificationProvider(): NotificationProvider {
  return new DemoNotificationProvider();
}

export function getProviderHealthOverview(): ProviderHealthStatus[] {
  const fxMode = (process.env.FX_PROVIDER || 'demo').toLowerCase();
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
  const hasEmailKey = Boolean(process.env.EMAIL_PROVIDER_API_KEY);
  const hasPayKey = Boolean(process.env.PAYMENT_PROVIDER_SECRET_KEY);
  const hasPayoutKey = Boolean(process.env.PAYOUT_PROVIDER_API_KEY);
  const hasKycKey = Boolean(process.env.KYC_PROVIDER_API_KEY);

  return [
    {
      category: 'database',
      activeAdapter: hasDatabaseUrl ? 'postgresql-configured' : 'local-sqlite-wal',
      mode: hasDatabaseUrl ? 'sandbox' : 'demo_simulated',
      configured: true,
      description: hasDatabaseUrl
        ? 'PostgreSQL connection string detected.'
        : 'Local SQLite database with double-entry ledger active.',
    },
    {
      category: 'exchange_rates',
      activeAdapter: fxMode === 'frankfurter' ? 'frankfurter-ecb' : 'demo-simulated-fx',
      mode: fxMode === 'frankfurter' ? 'live' : 'demo_simulated',
      configured: true,
      description:
        fxMode === 'frankfurter'
          ? 'Frankfurter ECB reference rates with simulated corridor fallback.'
          : 'Simulated demonstration exchange rates active (explicitly labeled).',
    },
    {
      category: 'payment_collection',
      activeAdapter: hasPayKey ? (process.env.PAYMENT_PROVIDER || 'custom') : 'demo-payment-collector',
      mode: hasPayKey ? 'sandbox' : 'demo_simulated',
      configured: hasPayKey,
      description: hasPayKey
        ? 'External payment collection credentials configured.'
        : 'Simulated payment tokenization active. No real customer funds are collected.',
    },
    {
      category: 'payouts',
      activeAdapter: hasPayoutKey ? (process.env.PAYOUT_PROVIDER || 'custom') : 'demo-payout-rail',
      mode: hasPayoutKey ? 'sandbox' : 'demo_simulated',
      configured: hasPayoutKey,
      description: hasPayoutKey
        ? 'External international payout partner configured.'
        : 'Simulated payout rail active. Real payouts require licensed partner agreements.',
    },
    {
      category: 'kyc_aml',
      activeAdapter: hasKycKey ? (process.env.KYC_PROVIDER || 'custom') : 'demo-kyc-screening',
      mode: hasKycKey ? 'sandbox' : 'demo_simulated',
      configured: hasKycKey,
      description: hasKycKey
        ? 'External identity verification adapter configured.'
        : 'Simulated KYC state machine. Do not upload real government IDs in demo mode.',
    },
    {
      category: 'email',
      activeAdapter: hasEmailKey ? (process.env.EMAIL_PROVIDER || 'custom') : 'in-app-only',
      mode: hasEmailKey ? 'sandbox' : 'demo_simulated',
      configured: hasEmailKey,
      description: hasEmailKey
        ? 'Email delivery adapter configured.'
        : 'In-app notification center active; external email delivery unconfigured.',
    },
  ];
}
