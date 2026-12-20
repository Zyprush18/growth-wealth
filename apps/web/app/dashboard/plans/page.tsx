'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, formatRupiah } from '@/lib/api';
import { MorphButton } from '@/components/MorphButton';
import { Sheet } from '@/components/Sheet';
import { Toast } from '@/components/Toast';

interface ImpactPos {
  saldo: number;
  rencana: number;
  sisa: number;
  status: 'cukup' | 'kurang';
  kurang: number;
}
interface PlanItem {
  id: string;
  name: string;
  amount: string | number;
  priority: number;
  fundSource: string;
  executedAt: string | null;
}
interface Plan {
  id: string;
  cashOnHand: string | number;
  impact: Record<string, ImpactPos>;
  status: string;
  aiRecommendation: { summary: string; priorities: string[]; risks: string[] } | null;
  createdAt: string;
  items: PlanItem[];
}
interface DraftItem {
  name: string;
  amount: string;
  priority: string;
  fund_source: string;
}

const posLabels: Record<string, string> = {
  pokok: 'Uang Pokok',
  darurat: 'Dana Darurat',
  keinginan: 'Dana Keinginan',
  dingin: 'Uang Dingin',
};
const emptyItem: DraftItem = { name: '', amount: '', priority: '1', fund_source: 'pokok' };

export default function PlansPage() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [cash, setCash] = useState('');
  const [items, setItems] = useState<DraftItem[]>([{ ...emptyItem }]);
  const [toast, setToast] = useState<string | null>(null);
  const [advising, setAdvising] = useState<string | null>(null);
  const [advice, setAdvice] = useState<Record<string, { text?: string; rec?: Plan['aiRecommendation']; fallback?: string }>>({});

  const load = useCallback(async () => {
    const res = await api<{ items: Plan[] }>('/spending-plans');
    setPlans(res.items);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : 'Gagal memuat rencana'));
  }, [load]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitState !== 'idle') return;
    setError(null);
    const cashNum = Number(cash);
    if (!Number.isInteger(cashNum) || cashNum <= 0) {
      setError('Uang di tangan harus bilangan bulat rupiah lebih dari 0');
      return;
    }
    const payloadItems = [];
    for (const [i, it] of items.entries()) {
      const amt = Number(it.amount);
      if (!it.name.trim()) return setError(`Item ${i + 1}: nama wajib diisi`);
      if (!Number.isInteger(amt) || amt <= 0) return setError(`Item ${i + 1}: nominal harus bilangan bulat > 0`);
      payloadItems.push({
        name: it.name.trim(),
        amount: amt,
        priority: Number(it.priority),
        fund_source: it.fund_source,
      });
    }
    setSubmitState('loading');
    try {
      await api('/spending-plans', {
        method: 'POST',
        body: JSON.stringify({ cash_on_hand: cashNum, items: payloadItems }),
      });
      setSubmitState('success');
      setToast('Rencana belanja tersimpan dan dampaknya sudah dihitung');
      setCash('');
      setItems([{ ...emptyItem }]);
      await load();
      setTimeout(() => {
        setOpen(false);
        setSubmitState('idle');
      }, 800);
    } catch (err) {
      setSubmitState('idle');
      setError(err instanceof Error ? err.message : 'Gagal menyimpan');
    }
  }

  async function askAi(planId: string) {
    setAdvising(planId);
    setAdvice((a) => ({ ...a, [planId]: {} }));
    try {
      const res = await api<{ ai_recommendation: Plan['aiRecommendation']; fallback_text: string | null }>(`/spending-plans/${planId}/advice`, { method: 'POST' });
      setAdvice((a) => ({ ...a, [planId]: { rec: res.ai_recommendation, fallback: res.fallback_text ?? undefined } }));
      await load();
    } catch (err) {
      setAdvice((a) => ({ ...a, [planId]: { fallback: err instanceof Error ? err.message : 'Gagal meminta saran' } }));
    } finally {
      setAdvising(null);
    }
  }

  async function execute(itemId: string) {
    try {
      await api(`/spending-plan-items/${itemId}/execute`, { method: 'POST' });
      setToast('Item ditandai dieksekusi. Saldo pos berkurang.');
      await load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Gagal mengeksekusi item');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Modul 2</p>
          <h1 className="text-[28px] font-semibold md:text-[32px]">Smart allocation</h1>
          <p className="mt-1 max-w-[620px] text-sm text-muted">Masukkan uang di tangan dan daftar rencana belanja. Backend menghitung dampak tiap pos; AI hanya menyusun narasi dari angka itu.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setError(null); setOpen(true); }}>
          Buat rencana
        </button>
      </div>

      {error && !open && (
        <p role="alert" className="card border-danger text-danger">
          {error}
        </p>
      )}

      {!plans ? (
        <div className="space-y-4">
          <div className="skeleton h-36 w-full" />
          <div className="skeleton h-36 w-full" />
        </div>
      ) : plans.length === 0 ? (
        <div className="card text-muted">Belum ada rencana belanja. Buat rencana pertama untuk melihat pos mana yang cukup dan mana yang kurang.</div>
      ) : (
        <div className="space-y-5">
          {plans.map((plan) => {
            const local = advice[plan.id];
            const rec = local?.rec ?? plan.aiRecommendation;
            const fallback = local?.fallback;
            return (
              <motion.article key={plan.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="label">Uang di tangan</p>
                    <p className="money text-xl font-medium">{formatRupiah(Number(plan.cashOnHand))}</p>
                    <p className="mt-1 font-mono text-xs text-muted">{new Date(plan.createdAt).toLocaleString('id-ID')}</p>
                  </div>
                  <span className="chip">{plan.status}</span>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {Object.entries(plan.impact).map(([pos, v]) => (
                    <div key={pos} className="rounded-xl border border-line p-3">
                      <p className="label mb-1">{posLabels[pos] ?? pos}</p>
                      <p className={`money text-sm font-medium ${v.status === 'kurang' ? 'text-danger' : ''}`}>
                        {v.status === 'cukup' ? formatRupiah(v.sisa) : `Kurang ${formatRupiah(v.kurang)}`}
                      </p>
                      <p className="mt-1 text-xs text-muted">Rencana {formatRupiah(v.rencana)}</p>
                    </div>
                  ))}
                </div>

                <ul className="divide-y divide-line border-t border-line">
                  {plan.items.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {item.name} <span className="chip ml-1">P{item.priority}</span>
                        </p>
                        <p className="font-mono text-xs text-muted">
                          {formatRupiah(Number(item.amount))} · {posLabels[item.fundSource] ?? item.fundSource}
                        </p>
                      </div>
                      {item.executedAt ? (
                        <span className="text-sm font-medium text-success">Sudah dieksekusi</span>
                      ) : (
                        <button type="button" className="btn btn-secondary" onClick={() => execute(item.id)}>
                          Tandai dieksekusi
                        </button>
                      )}
                    </li>
                  ))}
                </ul>

                <div className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-semibold">Saran pengelolaan</h2>
                    <button type="button" className="btn btn-secondary" disabled={advising === plan.id} onClick={() => askAi(plan.id)}>
                      {advising === plan.id ? 'Menyusun…' : 'Minta saran AI'}
                    </button>
                  </div>
                  {advising === plan.id ? (
                    <div className="mt-4 space-y-2">
                      <div className="skeleton h-4 w-3/4" />
                      <div className="skeleton h-4 w-1/2" />
                    </div>
                  ) : rec ? (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="mt-4 space-y-3 text-sm">
                      <p>{rec.summary}</p>
                      {rec.priorities.length > 0 && (
                        <div>
                          <p className="label">Prioritas</p>
                          <ul className="list-disc space-y-1 pl-5">
                            {rec.priorities.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {rec.risks.length > 0 && (
                        <div>
                          <p className="label">Risiko</p>
                          <ul className="list-disc space-y-1 pl-5">
                            {rec.risks.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </motion.div>
                  ) : (
                    <p className="mt-4 text-sm text-muted">{fallback ?? 'Belum ada saran AI. Dampak di atas dihitung backend dan tetap bisa dipakai tanpa AI.'}</p>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Buat rencana belanja">
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <div>
            <label className="label" htmlFor="cash">
              Uang di tangan (Rp)
            </label>
            <input id="cash" className="input money" inputMode="numeric" required value={cash} onChange={(e) => setCash(e.target.value.replace(/[^\d]/g, ''))} placeholder="5000000" />
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="label !mb-0">Daftar item</span>
              <button type="button" className="btn btn-secondary !min-h-[44px] !px-3 text-sm" onClick={() => setItems((x) => [...x, { ...emptyItem }])}>
                Tambah item
              </button>
            </div>
            {items.map((it, idx) => (
              <fieldset key={idx} className="space-y-2 rounded-xl border border-line p-3">
                <legend className="px-1 text-xs text-muted">Item {idx + 1}</legend>
                <input
                  aria-label={`Nama item ${idx + 1}`}
                  className="input"
                  placeholder="Nama barang"
                  value={it.name}
                  onChange={(e) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    aria-label={`Nominal item ${idx + 1}`}
                    className="input money"
                    inputMode="numeric"
                    placeholder="Nominal"
                    value={it.amount}
                    onChange={(e) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, amount: e.target.value.replace(/[^\d]/g, '') } : x)))}
                  />
                  <select aria-label={`Prioritas item ${idx + 1}`} className="input" value={it.priority} onChange={(e) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, priority: e.target.value } : x)))}>
                    <option value="1">Prioritas 1</option>
                    <option value="2">Prioritas 2</option>
                    <option value="3">Prioritas 3</option>
                  </select>
                </div>
                <select aria-label={`Pos item ${idx + 1}`} className="input" value={it.fund_source} onChange={(e) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, fund_source: e.target.value } : x)))}>
                  <option value="pokok">Uang Pokok</option>
                  <option value="darurat">Dana Darurat</option>
                  <option value="keinginan">Dana Keinginan</option>
                  <option value="dingin">Uang Dingin</option>
                </select>
                {items.length > 1 && (
                  <button type="button" className="text-sm text-danger underline underline-offset-4" onClick={() => setItems((xs) => xs.filter((_, i) => i !== idx))}>
                    Hapus item
                  </button>
                )}
              </fieldset>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <MorphButton state={submitState} className="w-full" />
        </form>
      </Sheet>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
