'use client';

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, formatRupiah } from '@/lib/api';
import { AnimatedBalance } from '@/components/AnimatedBalance';
import { MorphButton } from '@/components/MorphButton';
import { Sheet } from '@/components/Sheet';
import { Toast } from '@/components/Toast';
import { motionTokens } from '@/lib/motion/tokens';

interface IncomeRow {
  id: string;
  sourceName: string;
  grossAmount: string | number;
  uangPokok: string | number;
  danaDarurat: string | number;
  danaKeinginan: string | number;
  uangDingin: string | number;
  receivedAt: string;
  note: string | null;
}
interface Balances {
  pokok: number;
  darurat: number;
  keinginan: number;
  dingin: number;
}

export default function IncomePage() {
  const [rows, setRows] = useState<IncomeRow[] | null>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [open, setOpen] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [delta, setDelta] = useState<{ id: number; amount: number } | null>(null);
  const [newId, setNewId] = useState<string | null>(null);

  const [sourceName, setSourceName] = useState('');
  const [gross, setGross] = useState('');
  const [receivedAt, setReceivedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');

  const load = useCallback(async (p: number) => {
    const [b, list] = await Promise.all([
      api<{ balances: Balances }>('/balances'),
      api<{ items: IncomeRow[]; has_more: boolean }>(`/income?page=${p}`),
    ]);
    setBalances(b.balances);
    setRows(list.items);
    setHasMore(list.has_more);
    setPage(p);
  }, []);

  useEffect(() => {
    load(1).catch((e) => setError(e instanceof Error ? e.message : 'Gagal memuat'));
  }, [load]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitState !== 'idle') return;
    setError(null);
    const amount = Number(gross);
    if (!Number.isInteger(amount) || amount <= 0) {
      setError('Nominal harus bilangan bulat rupiah lebih dari 0');
      return;
    }
    setSubmitState('loading');
    try {
      const res = await api<{ allocation: IncomeRow; balances: Balances }>('/income', {
        method: 'POST',
        body: JSON.stringify({
          source_name: sourceName,
          gross_amount: amount,
          received_at: receivedAt,
          note: note.trim() || null,
        }),
      });
      setSubmitState('success');
      setNewId(res.allocation.id);
      setDelta({ id: Date.now(), amount: Number(res.allocation.uangDingin) });
      setToast(`Tersimpan: ${formatRupiah(amount)} dibagi ke 4 pos`);
      setSourceName('');
      setGross('');
      setNote('');
      await load(1);
      setTimeout(() => {
        setOpen(false);
        setSubmitState('idle');
      }, 800);
    } catch (err) {
      setSubmitState('idle');
      setError(err instanceof Error ? err.message : 'Gagal menyimpan');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Modul 1</p>
          <h1 className="text-[28px] font-semibold md:text-[32px]">Pemasukan</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setError(null); setOpen(true); }}>
          Catat pemasukan
        </button>
      </div>

      {balances && (
        <div className="relative grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AnimatePresence>
            {delta && (
              <motion.span
                key={delta.id}
                initial={{ opacity: 0, y: 0 }}
                animate={{ opacity: [0, 1, 1, 0], y: -12 }}
                transition={{ duration: motionTokens.delta, ease: 'easeOut' }}
                onAnimationComplete={() => setDelta(null)}
                className="money pointer-events-none absolute -top-6 right-2 z-10 text-sm font-medium text-success"
              >
                +{formatRupiah(delta.amount)}
              </motion.span>
            )}
          </AnimatePresence>
          {([
            ['pokok', 'Uang Pokok'],
            ['darurat', 'Dana Darurat'],
            ['keinginan', 'Dana Keinginan'],
            ['dingin', 'Uang Dingin'],
          ] as const).map(([k, label]) => (
            <div key={k} className="card min-w-0">
              <p className="label">{label}</p>
              <AnimatedBalance value={balances[k]} className={`block overflow-hidden text-[20px] lg:text-[24px] ${balances[k] < 0 ? 'text-danger' : ''}`} />
            </div>
          ))}
        </div>
      )}

      <section className="card">
        <h2 className="text-xl font-semibold">Riwayat pemasukan</h2>
        {!rows ? (
          <div className="mt-4 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-14 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="mt-4 text-muted">Belum ada pemasukan tercatat.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {rows.map((row, i) => (
              <motion.li
                key={row.id}
                layout
                initial={i < 8 ? { opacity: 0, y: -8 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: motionTokens.row, delay: Math.min(i, 8) * 0.04, ease: motionTokens.easeOut }}
                className="py-4"
                style={row.id === newId ? { background: 'rgba(27,127,75,0.08)', borderRadius: 12, paddingInline: 8 } : undefined}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{row.sourceName}</p>
                    <p className="font-mono text-xs text-muted">{row.receivedAt.slice(0, 10)}</p>
                    {row.note && <p className="mt-1 text-sm text-muted">{row.note}</p>}
                  </div>
                  <div className="text-right">
                    <p className="money font-medium">{formatRupiah(Number(row.grossAmount))}</p>
                    <p className="money mt-1 text-xs text-muted">
                      {formatRupiah(Number(row.uangPokok))} / {formatRupiah(Number(row.danaDarurat))} / {formatRupiah(Number(row.danaKeinginan))} /{' '}
                      {formatRupiah(Number(row.uangDingin))}
                    </p>
                  </div>
                </div>
              </motion.li>
            ))}
          </ul>
        )}
        {(hasMore || page > 1) && (
          <div className="mt-4 flex justify-between gap-2">
            <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => load(page - 1)}>
              Sebelumnya
            </button>
            <button type="button" className="btn btn-secondary" disabled={!hasMore} onClick={() => load(page + 1)}>
              Berikutnya
            </button>
          </div>
        )}
      </section>

      <Sheet open={open} onClose={() => setOpen(false)} title="Catat pemasukan">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="source">
              Sumber pemasukan
            </label>
            <input id="source" className="input" required maxLength={80} value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder="Gaji, proyek lepas" />
          </div>
          <div>
            <label className="label" htmlFor="gross">
              Nominal kotor (Rp)
            </label>
            <input id="gross" className="input money" inputMode="numeric" required value={gross} onChange={(e) => setGross(e.target.value.replace(/[^\d]/g, ''))} placeholder="10000000" />
            {gross && <p className="money mt-1 text-xs text-muted">{formatRupiah(Number(gross))}</p>}
          </div>
          <div>
            <label className="label" htmlFor="received">
              Tanggal diterima
            </label>
            <input id="received" type="date" className="input" required value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="note">
              Catatan (opsional)
            </label>
            <textarea id="note" className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <p className="text-xs text-muted">Dibagi backend: 60% Pokok, 20% Darurat, 10% Keinginan, sisa pembulatan ke Uang Dingin.</p>
          <MorphButton state={submitState} className="w-full" />
        </form>
      </Sheet>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
