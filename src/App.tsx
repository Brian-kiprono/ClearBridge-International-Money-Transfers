import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PublicLayout } from './components/PublicLayout';
import { AppShell } from './components/AppShell';
import { ConversionCalculator } from './components/ConversionCalculator';
import { fromMinorUnits } from './lib/money';
import {
  AboutPage,
  ContactPage,
  CurrenciesPage,
  HelpPage,
  HomePage,
  HowItWorksPage,
  LegalDraftPage,
  PricingPage,
  SecurityPage,
} from './pages/PublicPages';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { SendTransferPage } from './pages/SendTransferPage';
import { TransferTrackingPage } from './pages/TransferTrackingPage';
import { RecipientsPage } from './pages/RecipientsPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { NotificationsPage, SettingsPage } from './pages/SettingsAndNotificationsPage';
import { AdminPage } from './pages/AdminPage';

function WorkspaceRouter() {
  const { user, currentPath, navigate } = useAuth();

  if (!user) {
    return (
      <PublicLayout>
        <LoginPage />
      </PublicLayout>
    );
  }

  if (currentPath === '/app' || currentPath === '/app/') {
    return (
      <AppShell breadcrumb="Dashboard">
        <DashboardPage />
      </AppShell>
    );
  }

  if (currentPath === '/app/send') {
    return (
      <AppShell breadcrumb="Send Money">
        <SendTransferPage />
      </AppShell>
    );
  }

  if (currentPath === '/app/converter') {
    return (
      <AppShell breadcrumb="Currency Converter">
        <div className="max-w-xl mx-auto space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-900">Currency Converter</h1>
          <ConversionCalculator
            onStartTransfer={(q) => {
              const params = new URLSearchParams({
                send: q.sendCurrency,
                receive: q.receiveCurrency,
                amount: fromMinorUnits(q.breakdown.sendAmountMinor, q.sendCurrency),
                funding: q.breakdown.fundingMethod,
              });
              navigate(`/app/send?${params.toString()}`);
            }}
          />
        </div>
      </AppShell>
    );
  }

  if (currentPath === '/app/recipients') {
    return (
      <AppShell breadcrumb="Recipients">
        <RecipientsPage />
      </AppShell>
    );
  }

  if (currentPath === '/app/transfers') {
    return (
      <AppShell breadcrumb="Transactions">
        <TransactionsPage />
      </AppShell>
    );
  }

  if (currentPath.startsWith('/app/transfers/')) {
    const id = currentPath.replace('/app/transfers/', '').split('/')[0];
    return (
      <AppShell breadcrumb="Track Transfer">
        <TransferTrackingPage transferId={id} />
      </AppShell>
    );
  }

  if (currentPath === '/app/notifications') {
    return (
      <AppShell breadcrumb="Notifications">
        <NotificationsPage />
      </AppShell>
    );
  }

  if (currentPath === '/app/settings') {
    return (
      <AppShell breadcrumb="Settings">
        <SettingsPage />
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumb="Dashboard">
      <DashboardPage />
    </AppShell>
  );
}

function AppRouter() {
  const { currentPath } = useAuth();

  if (currentPath.startsWith('/admin')) {
    return <AdminPage />;
  }

  if (currentPath.startsWith('/app')) {
    return <WorkspaceRouter />;
  }

  return (
    <PublicLayout>
      {currentPath === '/' && <HomePage />}
      {currentPath === '/about' && <AboutPage />}
      {currentPath === '/how-it-works' && <HowItWorksPage />}
      {currentPath === '/pricing' && <PricingPage />}
      {currentPath === '/currencies' && <CurrenciesPage />}
      {currentPath === '/security' && <SecurityPage />}
      {currentPath === '/help' && <HelpPage />}
      {currentPath === '/contact' && <ContactPage />}
      {currentPath === '/legal/privacy' && <LegalDraftPage doc="privacy" />}
      {currentPath === '/legal/terms' && <LegalDraftPage doc="terms" />}
      {currentPath === '/legal/cookies' && <LegalDraftPage doc="cookies" />}
      {currentPath === '/login' && <LoginPage />}
      {currentPath === '/register' && <RegisterPage />}
      {currentPath === '/forgot-password' && <ForgotPasswordPage />}
      {![
        '/',
        '/about',
        '/how-it-works',
        '/pricing',
        '/currencies',
        '/security',
        '/help',
        '/contact',
        '/legal/privacy',
        '/legal/terms',
        '/legal/cookies',
        '/login',
        '/register',
        '/forgot-password',
      ].includes(currentPath) && <HomePage />}
    </PublicLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
