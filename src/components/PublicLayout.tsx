import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PLATFORM_CONFIG } from '../config/platform';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { user, currentPath, navigate } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinks = [
    { label: 'How it works', href: '/how-it-works' },
    { label: 'Pricing', href: '/pricing' },
    { label: 'Currencies', href: '/currencies' },
    { label: 'Security', href: '/security' },
    { label: 'Help', href: '/help' },
  ];

  const handleNav = (href: string) => {
    setMobileMenuOpen(false);
    navigate(href);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleNav('/');
            }}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {PLATFORM_CONFIG.brandName}
          </a>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Primary">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(link.href);
                }}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors ${
                  currentPath === link.href ? 'text-slate-900 font-semibold underline' : ''
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNav(user ? '/app' : '/login')}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Sign in'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(link.href);
                }}
                className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {link.label}
              </a>
            ))}
            <a
              href="/register"
              onClick={(e) => {
                e.preventDefault();
                handleNav('/register');
              }}
              className="block py-2.5 px-3 rounded-lg text-sm font-semibold text-teal-700 hover:bg-teal-50"
            >
              Create free demo account
            </a>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Quiet Structured Footer */}
      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-slate-800">
            <div className="space-y-3">
              <span className="font-display text-lg font-bold text-white block">
                {PLATFORM_CONFIG.brandName}
              </span>
              <p className="text-xs leading-relaxed text-slate-400">
                International money transfer architecture built around transparent pricing, double-entry ledger accounting, and interchangeable payment partners.
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-white mb-3">Platform</h3>
              <ul className="space-y-2 text-xs text-slate-400">
                <li><button type="button" onClick={() => navigate('/how-it-works')} className="hover:text-white">How It Works</button></li>
                <li><button type="button" onClick={() => navigate('/pricing')} className="hover:text-white">Pricing &amp; Fees</button></li>
                <li><button type="button" onClick={() => navigate('/currencies')} className="hover:text-white">Supported Currencies</button></li>
                <li><button type="button" onClick={() => navigate('/security')} className="hover:text-white">Security &amp; Ledger</button></li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-white mb-3">Company</h3>
              <ul className="space-y-2 text-xs text-slate-400">
                <li><button type="button" onClick={() => navigate('/about')} className="hover:text-white">About ClearBridge</button></li>
                <li><button type="button" onClick={() => navigate('/help')} className="hover:text-white">Help Center</button></li>
                <li><button type="button" onClick={() => navigate('/contact')} className="hover:text-white">Contact</button></li>
                <li><button type="button" onClick={() => navigate('/admin')} className="hover:text-white">Admin Console</button></li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-white mb-3">Legal Templates (Draft)</h3>
              <ul className="space-y-2 text-xs text-slate-400">
                <li><button type="button" onClick={() => navigate('/legal/privacy')} className="hover:text-white">Privacy Policy (Draft)</button></li>
                <li><button type="button" onClick={() => navigate('/legal/terms')} className="hover:text-white">Terms of Service (Draft)</button></li>
                <li><button type="button" onClick={() => navigate('/legal/cookies')} className="hover:text-white">Cookie Policy (Draft)</button></li>
              </ul>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} {PLATFORM_CONFIG.brandName}. Demonstration platform — not a licensed bank or money transmitter.</p>
            <p>{PLATFORM_CONFIG.supportEmail}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
