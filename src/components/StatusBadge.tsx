import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { TransferStatus } from '../shared/types';

const STATUS_META: Record<
  TransferStatus,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  draft: { label: 'Draft', colorClass: 'text-slate-600', Icon: Clock },
  awaiting_payment: { label: 'Awaiting payment', colorClass: 'text-amber-700', Icon: Clock },
  payment_processing: { label: 'Payment processing', colorClass: 'text-amber-700', Icon: RefreshCw },
  funds_received: { label: 'Funds received', colorClass: 'text-teal-700', Icon: CheckCircle2 },
  compliance_review: { label: 'Compliance review', colorClass: 'text-amber-700', Icon: ShieldAlert },
  processing: { label: 'Processing', colorClass: 'text-teal-700', Icon: RefreshCw },
  sent_to_payout_provider: { label: 'Sent to payout partner', colorClass: 'text-teal-700', Icon: Send },
  completed: { label: 'Completed', colorClass: 'text-emerald-700', Icon: CheckCircle2 },
  failed: { label: 'Failed', colorClass: 'text-red-700', Icon: XCircle },
  cancelled: { label: 'Cancelled', colorClass: 'text-slate-600', Icon: XCircle },
  refunded: { label: 'Refunded', colorClass: 'text-slate-700', Icon: AlertCircle },
};

/**
 * Unboxed accessible status indicator pairing color with explicit text label and icon (Zero-Pill Rule).
 */
export function StatusIndicator({ status }: { status: TransferStatus }) {
  const meta = STATUS_META[status] || STATUS_META.processing;
  const Icon = meta.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.colorClass}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
