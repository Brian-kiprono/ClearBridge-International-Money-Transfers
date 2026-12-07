import { z } from 'zod';
import { CURRENCY_REGISTRY } from '../config/platform';

const currencyCodes = Object.keys(CURRENCY_REGISTRY) as [string, ...string[]];

export const CurrencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((code) => currencyCodes.includes(code), {
    message: 'Unsupported currency code',
  });

export const FundingMethodSchema = z.enum([
  'bank_transfer',
  'debit_card',
  'credit_card',
  'mobile_money',
]);

export const DeliveryMethodSchema = z.enum(['bank_deposit', 'mobile_wallet', 'instant_rail']);

export const MonetaryStringSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,6})?$/, 'Enter a valid positive amount')
  .refine((val) => {
    const num = Number(val);
    return Number.isFinite(num) && num > 0;
  }, 'Amount must be greater than zero');

export const RegisterSchema = z.object({
  email: z.string().trim().email('Valid email address required').max(180),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  country: z.string().trim().min(2).max(2).toUpperCase().default('US'),
  accountType: z.enum(['personal', 'business']).default('personal'),
  preferredCurrency: CurrencyCodeSchema.default('USD'),
});

export const LoginSchema = z.object({
  email: z.string().trim().email('Valid email address required'),
  password: z.string().min(1, 'Password is required').max(128),
});

export const ProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  country: z.string().trim().length(2).toUpperCase().optional(),
  preferredLanguage: z.enum(['en', 'fr', 'es', 'de']).optional(),
  preferredCurrency: CurrencyCodeSchema.optional(),
  accountType: z.enum(['personal', 'business']).optional(),
});

export const QuoteRequestSchema = z
  .object({
    sendCurrency: CurrencyCodeSchema,
    receiveCurrency: CurrencyCodeSchema,
    amount: MonetaryStringSchema,
    direction: z.enum(['send', 'receive']).default('send'),
    fundingMethod: FundingMethodSchema.default('bank_transfer'),
    deliveryMethod: DeliveryMethodSchema.default('bank_deposit'),
  })
  .refine((d) => d.sendCurrency !== d.receiveCurrency, {
    message: 'Sending and receiving currencies must differ',
    path: ['receiveCurrency'],
  });

export const RecipientInputSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Recipient name is required').max(120),
    nickname: z.string().trim().max(60).optional().nullable(),
    countryCode: z.string().trim().length(2).toUpperCase(),
    currency: CurrencyCodeSchema,
    deliveryMethod: DeliveryMethodSchema,
    bankName: z.string().trim().max(100).optional().nullable(),
    accountNumber: z.string().trim().max(40).optional().nullable(),
    routingCode: z.string().trim().max(30).optional().nullable(),
    iban: z.string().trim().max(40).optional().nullable(),
    swiftBic: z.string().trim().max(16).optional().nullable(),
    mobileNumber: z.string().trim().max(24).optional().nullable(),
    isPreferred: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.deliveryMethod === 'mobile_wallet') {
      if (!data.mobileNumber || data.mobileNumber.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['mobileNumber'],
          message: 'Valid mobile wallet number is required for mobile delivery',
        });
      }
    } else {
      const hasBankIdentifier =
        (data.accountNumber && data.accountNumber.length >= 4) ||
        (data.iban && data.iban.length >= 15);
      if (!hasBankIdentifier) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['accountNumber'],
          message: 'Account number or IBAN is required for bank delivery',
        });
      }
    }
  });

export const CreateTransferSchema = z.object({
  quoteId: z.string().uuid('Valid quote identifier required'),
  recipientId: z.string().uuid('Valid recipient identifier required'),
  fundingMethod: FundingMethodSchema,
  idempotencyKey: z.string().trim().min(12).max(100),
  purposeNote: z.string().trim().max(140).optional(),
  paymentToken: z.string().trim().max(128).optional(),
});

export const AdminUpdatePricingSchema = z.object({
  fixedFeeUsd: MonetaryStringSchema,
  percentageFeeBps: z.number().int().min(0).max(1000),
  minFeeUsd: MonetaryStringSchema,
  maxFeeUsd: MonetaryStringSchema,
  active: z.boolean(),
});

export const AdminUpdateCorridorSchema = z.object({
  active: z.boolean(),
  minSendMinor: z.number().int().positive(),
  maxSendMinor: z.number().int().positive(),
});

export const AdminUserStatusSchema = z.object({
  accountStatus: z.enum(['active', 'restricted', 'suspended']),
  verificationStatus: z
    .enum(['unverified', 'demo_pending', 'demo_verified', 'requires_provider'])
    .optional(),
  reason: z.string().trim().min(4).max(240),
});
