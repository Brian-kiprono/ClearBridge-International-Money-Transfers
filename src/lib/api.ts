import { jsPDF } from 'jspdf';
import type { TransferRecord } from '../shared/types';

export class ApiError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'ApiError';
  }
}

let inMemoryBearerToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryBearerToken;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (inMemoryBearerToken) {
    headers['Authorization'] = `Bearer ${inMemoryBearerToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (res.headers.get('content-type')?.includes('text/csv')) {
    if (!res.ok) {
      throw new ApiError(res.status, 'CSV_EXPORT_FAILED', 'Failed to export CSV statement');
    }
    return (await res.text()) as unknown as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = data?.error?.code || 'REQUEST_FAILED';
    const message = data?.error?.message || `Request failed with status ${res.status}`;
    throw new ApiError(res.status, code, message);
  }

  return data as T;
}

export async function downloadCsvStatement(): Promise<void> {
  const csv = await apiRequest<string>('/api/statements/csv');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `clearbridge-statement-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generatePdfStatement(userFullName: string, userEmail: string, transfers: TransferRecord[]): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('ClearBridge — Activity Statement', 40, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Account Holder: ${userFullName} (${userEmail})`, 40, 68);
  doc.text(`Generated: ${new Date().toISOString()}`, 40, 82);
  doc.text('Notice: Demonstration environment statement. Simulated transfers do not represent regulated money movement.', 40, 96);

  doc.setDrawColor(226, 232, 240);
  doc.line(40, 110, pageWidth - 40, 110);

  let y = 132;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Reference', 40, y);
  doc.text('Date', 130, y);
  doc.text('Recipient', 205, y);
  doc.text('Sent', 330, y);
  doc.text('Received', 415, y);
  doc.text('Status', 505, y);

  y += 8;
  doc.line(40, y, pageWidth - 40, y);
  y += 14;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  if (transfers.length === 0) {
    doc.text('No transfers recorded for the selected period.', 40, y);
  } else {
    for (const t of transfers.slice(0, 35)) {
      if (y > 770) {
        doc.addPage();
        y = 50;
      }
      doc.setTextColor(15, 23, 42);
      doc.text(t.reference, 40, y);
      doc.text(t.createdAt.slice(0, 10), 130, y);
      doc.text(t.recipientName.slice(0, 22), 205, y);
      doc.text(t.sendAmountFormatted, 330, y);
      doc.text(t.receiveAmountFormatted, 415, y);
      doc.text(t.status.replace(/_/g, ' '), 505, y);
      y += 18;
    }
  }

  doc.save(`clearbridge-statement-${new Date().toISOString().slice(0, 10)}.pdf`);
}
