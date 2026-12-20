'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { api, formatRupiah } from '@/lib/api';
import { AnimatedBalance } from '@/components/AnimatedBalance';
import { motionTokens } from '@/lib/motion/tokens';

interface Balances {
  pokok: number;
  darurat: number;
  keinginan: number;
  dingin: number;
}
interface IncomeRow {
  id: string;
  sourceName: string;
  grossAmount: string | number;
  receivedAt: string;
}

const pos: { key: keyof Balances; label: string }[] = [
  { key: 'pokok', label: 'Uang Pokok' },
  { key: 'darurat', label: 'Dana Darurat' },
  { key: 'keinginan', label: 'Dana Keinginan' },
  { key: 'dingin', label: 'Uang Dingin' },
];

export default function DashboardPage() {
  const [balances, setBalances] = useState<Balances | null>(null);
  const [income, setIncome] = useState<IncomeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<{ balances: Balances }>('/balances'), api<{ items: IncomeRow[] }>('/income?page=1')])
      .then(([b, i]) => {
        if (cancelled) return;
        setBalances(b.balances);
        setIncome(i.items);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'Gagal memuat data'));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Ringkasan</p>
          <h1 className="text-[28px] font-semibold md:text-[32px]">Saldo empat pos</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/income" className="btn btn-primary">
            Catat pemasukan
          </Link>
          <Link href="/dashboard/plans" className="btn btn-secondary">
            Rencana belanja
          </Link>
        </div>
      </div>

      {error && (
        <p role="alert" className="card border-danger text-danger">
          {error}
        </p>
      )}

      {!balances ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pos.map((p) => (
            <div key={p.key} className="card space-y-3">
              <div className="skeleton h-3 w-24" />
              <div className="skeleton h-8 w-36" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pos.map((p) => (
            <div key={p.key} className="card min-w-0">
              <p className="label">{p.label}</p>
              <AnimatedBalance
                value={balances[p.key]}
                className={`block overflow-hidden text-[22px] font-medium lg:text-[26px] ${balances[p.key] < 0 ? 'text-danger' : ''}`}
              />
              {balances[p.key] < 0 && <p className="mt-2 text-xs text-danger">Saldo minus</p>}
            </div>
          ))}
        </div>
      )}

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Pemasukan terbaru</h2>
          <Link href="/dashboard/income" className="text-sm underline underline-offset-4">
            Riwayat
          </Link>
        </div>
        {!income ? (
          <div className="mt-4 space-y-3">
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-10 w-full" />
          </div>
        ) : income.length === 0 ? (
          <p className="mt-4 text-muted">Belum ada pemasukan. Catat pemasukan pertama untuk melihat pembagian 60/20/10/10.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {income.slice(0, 8).map((row, i) => (
              <motion.li
                key={row.id}
                layout
                initial={i < 8 ? { opacity: 0, y: -8 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: motionTokens.row, delay: Math.min(i, 8) * 0.04, ease: motionTokens.easeOut }}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{row.sourceName}</p>
                  <p className="font-mono text-xs text-muted">{row.receivedAt.slice(0, 10)}</p>
                </div>
                <span className="money text-right text-sm">{formatRupiah(Number(row.grossAmount))}</span>
              </motion.li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-wrap gap-2 md:hidden">
        <Link href="/dashboard/projects" className="btn btn-secondary">
          Proyek
        </Link>
        <Link href="/dashboard/notifications" className="btn btn-secondary">
          Notifikasi
        </Link>
      </section>
    </div>
  );
}
