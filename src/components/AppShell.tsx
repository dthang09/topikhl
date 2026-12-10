'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { PasswordDialog } from './PasswordDialog';
import { useSettings } from './SettingsProvider';

type NavItem = {
  href: string;
  label: string;
  shortLabel: string;
  icon: (active: boolean) => ReactNode;
};

const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Trang chủ',
    shortLabel: 'Học',
    icon: (active) => (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" />
      </svg>
    ),
  },
  {
    href: '/review',
    label: 'Ôn tập',
    shortLabel: 'Ôn',
    icon: (active) => (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <path d="M21 3v6h-6" />
      </svg>
    ),
  },
  {
    href: '/practice',
    label: 'Luyện tập',
    shortLabel: 'Luyện',
    icon: (active) => (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    ),
  },
  {
    href: '/decks',
    label: 'Bộ từ',
    shortLabel: 'Bộ từ',
    icon: (active) => (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <rect x="4" y="5" width="14" height="16" rx="2.5" />
        <path d="M8 3h10a2 2 0 0 1 2 2v13" />
      </svg>
    ),
  },
  {
    href: '/worksheet',
    label: 'Tạo phiếu',
    shortLabel: 'Phiếu',
    icon: (active) => (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M6 9V4h12v5" />
        <rect x="4" y="9" width="16" height="8" rx="2" />
        <path d="M7 17v3h10v-3" />
      </svg>
    ),
  },
  {
    href: '/settings',
    label: 'Cài đặt',
    shortLabel: 'Cài đặt',
    icon: (active) => (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
      </svg>
    ),
  },
];

function isNavActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/' || pathname.startsWith('/learn');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';
  const { settings, updateSettings } = useSettings();

  if (pathname.startsWith('/worksheet/print')) {
    return <>{children}</>;
  }

  const toggleTheme = () => {
    void updateSettings({
      theme: settings.theme === 'dark' ? 'light' : 'dark',
    });
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] transition-colors">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 md:hidden print:hidden">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="font-kr flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-teal-500 text-lg font-bold text-white shadow-sm">
            한
          </span>
          <div className="leading-tight">
            <span className="block text-sm font-bold text-slate-900 dark:text-white">
              Học Tiếng Hàn
            </span>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Lộ trình TOPIK I
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            settings.theme === 'dark'
              ? 'Chuyển sang chế độ sáng'
              : 'Chuyển sang chế độ tối'
          }
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700"
        >
          {settings.theme === 'dark' ? '☀️' : '🌙'}
        </button>
      </header>

      <div className="mx-auto flex min-h-screen max-w-6xl">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white/85 px-4 py-6 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/85 md:flex print:hidden">
          <div>
            <Link
              href="/"
              className="mb-8 flex items-center gap-3 rounded-2xl px-2 py-1"
            >
              <span className="font-kr flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-teal-500 text-xl font-bold text-white shadow-md shadow-indigo-500/20">
                한
              </span>
              <div className="leading-tight">
                <span className="block text-base font-bold text-slate-900 dark:text-white">
                  Học Tiếng Hàn
                </span>
                <span className="block text-xs font-medium text-teal-600 dark:text-teal-400">
                  Lộ trình TOPIK I
                </span>
              </div>
            </Link>

            <nav aria-label="Điều hướng chính" className="flex flex-col gap-1.5">
              {NAV_ITEMS.map((item) => {
                const active = isNavActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 shadow-xs ring-1 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                    }`}
                  >
                    <span
                      className={
                        active
                          ? 'text-indigo-600 dark:text-indigo-300'
                          : 'text-slate-400 dark:text-slate-500'
                      }
                    >
                      {item.icon(active)}
                    </span>
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span>
              {settings.theme === 'dark' ? 'Chế độ tối' : 'Chế độ sáng'}
            </span>
            <span aria-hidden="true">
              {settings.theme === 'dark' ? '☀️' : '🌙'}
            </span>
          </button>
        </aside>

        {/* Main content */}
        <main className="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 px-1.5 pt-1.5 pb-2 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden print:hidden"
      >
        <ul className="grid grid-cols-6 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {item.icon(active)}
                  <span className="truncate">{item.shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <PasswordDialog />
    </div>
  );
}
