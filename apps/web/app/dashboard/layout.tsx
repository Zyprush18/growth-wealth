'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { logout, refreshToken } from '@/lib/api';

const nav = [
  { href: '/dashboard', label: 'Beranda' },
  { href: '/dashboard/income', label: 'Pemasukan' },
  { href: '/dashboard/plans', label: 'Rencana' },
  { href: '/dashboard/investments', label: 'Investasi' },
  { href: '/dashboard/projects', label: 'Proyek' },
  { href: '/dashboard/notifications', label: 'Notifikasi' },
];

const mobileNav = nav.slice(0, 4);

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    refreshToken().then((ok) => {
      if (cancelled) return;
      if (!ok) router.replace('/login');
      else setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!ready) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-5">
        <div className="w-full max-w-[400px] space-y-3" aria-label="Memuat dashboard">
          <div className="skeleton h-6 w-40" />
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-24 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] md:grid md:grid-cols-[220px_1fr]">
      <aside className="hidden border-r border-line md:flex md:h-[100dvh] md:flex-col md:justify-between md:p-5">
        <div>
          <Link href="/" className="font-mono text-sm font-medium">
            Growth &amp; Wealth OS
          </Link>
          <nav className="mt-8 flex flex-col gap-1" aria-label="Navigasi dashboard">
            {nav.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium transition-colors duration-150 ${
                    active ? 'bg-ink text-paper' : 'text-muted hover:bg-white hover:text-ink'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <button
          type="button"
          className="btn btn-secondary w-full"
          onClick={async () => {
            await logout();
            router.replace('/login');
          }}
        >
          Keluar
        </button>
      </aside>

      <div className="min-w-0 pb-20 md:pb-0">
        <header className="flex min-h-14 items-center justify-between border-b border-line px-5 md:hidden">
          <Link href="/dashboard" className="font-mono text-sm font-medium">
            Growth &amp; Wealth OS
          </Link>
          <button
            type="button"
            className="text-sm text-muted underline-offset-4 hover:underline"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
          >
            Keluar
          </button>
        </header>
        <main className="mx-auto max-w-[1200px] px-5 py-6 md:py-8">{children}</main>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Navigasi bawah"
      >
        {mobileNav.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[56px] flex-1 items-center justify-center text-[13px] font-medium ${active ? 'text-accent' : 'text-muted'}`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
