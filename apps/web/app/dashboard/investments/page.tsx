'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, formatRupiah } from '@/lib/api';
import { MorphButton } from '@/components/MorphButton';
import { Sheet } from '@/components/Sheet';
import { Toast } from '@/components/Toast';

interface Investment {
  id: string;
  name: string;
  goal: string;
  horizonMonths: number;
  riskProfile: string;
  productType: string;
  riskNote: string;
  monthlyTarget: string | number;
  evaluationIntervalDays: number;
  nextEvaluationAt: string;
  status: string;
  riskCategories: string[];
}

const riskCategories = ['likuiditas', 'pasar', 'volatilitas', 'gagal_bayar'];
const reasons: { code: string; label: string }[] = [
  { code: 'emergency_used', label: 'Dana darurat terpakai' },
  { code: 'unexpected_expense', label: 'Pengeluaran mendadak' },
  { code: 'income_dropped', label: 'Pemasukan turun' },
  { code: 'other', label: 'Lainnya' },
];

export default function InvestmentsPage() {
  const [list, setList] = useState<Investment[] | null>(null);
  const [due, setDue] = useState<Investment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createState, setCreateState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [form, setForm] = useState({
    name: '', goal: '', horizon_months: '', risk_profile: 'moderat', product_type: 'reksadana',
    risk_categories: ['pasar'] as string[], risk_note: '', monthly_target: '', evaluation_interval_days: '30',
  });

  const [logInv, setLogInv] = useState<Investment | null>(null);
  const [logState, setLogState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [logError, setLogError] = useState<string | null>(null);
  const [logForm, setLogForm] = useState({
    period: new Date().toISOString().slice(0, 7),
    status: 'sanggup',
    amount_actual: '',
    reason_code: 'emergency_used',
    reason_note: '',
  });

  const [evalInv, setEvalInv] = useState<Investment | null>(null);
  const [evalState, setEvalState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalForm, setEvalForm] = useState({ outcome: 'lanjut', notes: '' });

  const load = useCallback(async () => {
    const [all, dueRes] = await Promise.all([
      api<{ items: Investment[] }>('/investments'),
      api<{ items: Investment[] }>('/evaluations/due'),
    ]);
    setList(all.items);
    setDue(dueRes.items);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : 'Gagal memuat investasi'));
  }, [load]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (createState !== 'idle') return;
    setError(null);
    const target = Number(form.monthly_target);
    const horizon = Number(form.horizon_months);
    const interval = Number(form.evaluation_interval_days);
    if (!form.name.trim() || !form.goal.trim() || !form.risk_note.trim()) return setError('Nama, tujuan, dan catatan risiko wajib diisi');
    if (!Number.isInteger(horizon) || horizon <= 0) return setError('Jangka waktu harus bulan positif');
    if (!Number.isInteger(target) || target <= 0) return setError('Target setoran bulanan harus > 0');
    if (form.risk_categories.length === 0) return setError('Pilih minimal satu kategori risiko');
    setCreateState('loading');
    try {
      await api('/investments', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          goal: form.goal.trim(),
          horizon_months: horizon,
          risk_profile: form.risk_profile,
          product_type: form.product_type,
          risk_categories: form.risk_categories,
          risk_note: form.risk_note.trim(),
          monthly_target: target,
          evaluation_interval_days: interval,
        }),
      });
      setCreateState('success');
      setToast('Investasi ditambahkan');
      setForm({ name: '', goal: '', horizon_months: '', risk_profile: 'moderat', product_type: 'reksadana', risk_categories: ['pasar'], risk_note: '', monthly_target: '', evaluation_interval_days: '30' });
      await load();
      setTimeout(() => { setCreateOpen(false); setCreateState('idle'); }, 800);
    } catch (err) {
      setCreateState('idle');
      setError(err instanceof Error ? err.message : 'Gagal menyimpan investasi');
    }
  }

  function openLog(inv: Investment) {
    setLogError(null);
    setResultBanner(null);
    setLogState('idle');
    setLogForm({ period: new Date().toISOString().slice(0, 7), status: 'sanggup', amount_actual: '', reason_code: 'emergency_used', reason_note: '' });
    setLogInv(inv);
  }

  async function onLog(e: React.FormEvent) {
    e.preventDefault();
    if (!logInv || logState !== 'idle') return;
    setLogError(null);
    const amount = logForm.status === 'sanggup' ? Number(logForm.amount_actual) : 0;
    if (logForm.status === 'sanggup' && (!Number.isFinite(amount) || amount <= 0)) return setLogError('Nominal aktual wajib > 0 untuk status Sanggup');
    if (logForm.status === 'sanggup' && !Number.isInteger(amount)) return setLogError('Nominal harus bilangan bulat rupiah');
    if (logForm.status === 'tidak_sanggup' && logForm.reason_code === 'other' && logForm.reason_note.trim().length < 5) {
      return setLogError('Catatan alasan minimal 5 karakter untuk pilihan Lainnya');
    }
    setLogState('loading');
    try {
      const res = await api<{ ai_analysis: { summary: string; suggestion: string } | null; fallback_text: string | null }>(`/investments/${logInv.id}/logs`, {
        method: 'POST',
        body: JSON.stringify({
          period: logForm.period,
          status: logForm.status,
          amount_actual: amount,
          reason_code: logForm.status === 'tidak_sanggup' ? logForm.reason_code : null,
          reason_note: logForm.status === 'tidak_sanggup' && logForm.reason_note.trim() ? logForm.reason_note.trim() : null,
        }),
      });
      setLogState('success');
      setToast('Log setoran tersimpan');
      if (res.ai_analysis) setResultBanner(`${logInv.name}: ${res.ai_analysis.summary} ${res.ai_analysis.suggestion}`);
      else if (res.fallback_text) setResultBanner(`${logInv.name}: ${res.fallback_text}`);
      await load();
      setTimeout(() => { setLogInv(null); setLogState('idle'); }, 900);
    } catch (err) {
      setLogState('idle');
      setLogError(err instanceof Error ? err.message : 'Gagal menyimpan log');
    }
  }

  async function onEval(e: React.FormEvent) {
    e.preventDefault();
    if (!evalInv || evalState !== 'idle') return;
    setEvalError(null);
    setEvalState('loading');
    try {
      await api(`/investments/${evalInv.id}/evaluations`, {
        method: 'POST',
        body: JSON.stringify({ outcome: evalForm.outcome, notes: evalForm.notes.trim() || null }),
      });
      setEvalState('success');
      setToast('Evaluasi selesai. Jadwal berikutnya dibuat.');
      await load();
      setTimeout(() => { setEvalInv(null); setEvalState('idle'); setEvalForm({ outcome: 'lanjut', notes: '' }); }, 800);
    } catch (err) {
      setEvalState('idle');
      setEvalError(err instanceof Error ? err.message : 'Gagal menyimpan evaluasi');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Modul 3</p>
          <h1 className="text-[28px] font-semibold md:text-[32px]">Tracker investasi</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setError(null); setCreateOpen(true); }}>
          Tambah investasi
        </button>
      </div>

      {error && !createOpen && (
        <p role="alert" className="card border-danger text-danger">{error}</p>
      )}
      {resultBanner && (
        <p role="status" className="card border-success text-sm">{resultBanner}</p>
      )}

      {due.length > 0 && (
        <section className="card border-accent">
          <h2 className="text-xl font-semibold">Jatuh tempo evaluasi</h2>
          <ul className="mt-4 divide-y divide-line">
            {due.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{inv.name}</p>
                  <p className="font-mono text-xs text-muted">Jadwal {inv.nextEvaluationAt}</p>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => { setEvalError(null); setEvalState('idle'); setEvalForm({ outcome: 'lanjut', notes: '' }); setEvalInv(inv); }}>
                  Selesaikan evaluasi
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!list ? (
        <div className="space-y-4">
          <div className="skeleton h-32 w-full" />
          <div className="skeleton h-32 w-full" />
        </div>
      ) : list.length === 0 ? (
        <div className="card text-muted">Belum ada investasi. Tambahkan investasi dengan tujuan, profil risiko, dan target setoran bulanan.</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {list.map((inv, i) => (
            <motion.article key={inv.id} initial={i < 8 ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04, duration: 0.35 }} className="card flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-semibold">{inv.name}</h2>
                  <p className="mt-1 text-sm text-muted">{inv.goal}</p>
                </div>
                <span className={`chip shrink-0 ${inv.status === 'closed' ? 'text-danger' : 'text-success'}`}>{inv.status === 'closed' ? 'Ditutup' : 'Aktif'}</span>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="label">Target bulanan</dt>
                  <dd className="money">{formatRupiah(Number(inv.monthlyTarget))}</dd>
                </div>
                <div>
                  <dt className="label">Evaluasi berikutnya</dt>
                  <dd className="font-mono text-sm">{inv.nextEvaluationAt}</dd>
                </div>
                <div>
                  <dt className="label">Profil / produk</dt>
                  <dd>{inv.riskProfile} · {inv.productType}</dd>
                </div>
                <div>
                  <dt className="label">Horizon</dt>
                  <dd>{inv.horizonMonths} bulan</dd>
                </div>
              </dl>
              <p className="text-sm text-muted">Risiko: {inv.riskCategories.join(', ')}. {inv.riskNote}</p>
              {inv.status === 'active' && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-primary" onClick={() => openLog(inv)}>
                    Catat setoran
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => { setEvalError(null); setEvalState('idle'); setEvalForm({ outcome: 'lanjut', notes: '' }); setEvalInv(inv); }}>
                    Evaluasi
                  </button>
                </div>
              )}
            </motion.article>
          ))}
        </div>
      )}

      <Sheet open={createOpen} onClose={() => setCreateOpen(false)} title="Tambah investasi">
        <form onSubmit={onCreate} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="inv-name">Nama</label>
            <input id="inv-name" className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="inv-goal">Tujuan</label>
            <input id="inv-goal" className="input" required value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} placeholder="Dana pendidikan anak" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="inv-horizon">Horizon (bulan)</label>
              <input id="inv-horizon" className="input money" inputMode="numeric" value={form.horizon_months} onChange={(e) => setForm({ ...form, horizon_months: e.target.value.replace(/[^\d]/g, '') })} />
            </div>
            <div>
              <label className="label" htmlFor="inv-target">Target bulanan (Rp)</label>
              <input id="inv-target" className="input money" inputMode="numeric" value={form.monthly_target} onChange={(e) => setForm({ ...form, monthly_target: e.target.value.replace(/[^\d]/g, '') })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="inv-profile">Profil risiko</label>
              <select id="inv-profile" className="input" value={form.risk_profile} onChange={(e) => setForm({ ...form, risk_profile: e.target.value })}>
                <option value="konservatif">Konservatif</option>
                <option value="moderat">Moderat</option>
                <option value="agresif">Agresif</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="inv-product">Produk</label>
              <select id="inv-product" className="input" value={form.product_type} onChange={(e) => setForm({ ...form, product_type: e.target.value })}>
                <option value="deposito">Deposito</option>
                <option value="obligasi">Obligasi</option>
                <option value="saham">Saham</option>
                <option value="reksadana">Reksadana</option>
                <option value="emas">Emas</option>
                <option value="kripto">Kripto</option>
              </select>
            </div>
          </div>
          <fieldset>
            <legend className="label">Kategori risiko (minimal 1)</legend>
            <div className="grid grid-cols-2 gap-2">
              {riskCategories.map((c) => (
                <label key={c} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-line px-3 text-sm">
                  <input
                    type="checkbox"
                    checked={form.risk_categories.includes(c)}
                    onChange={(e) => setForm({ ...form, risk_categories: e.target.checked ? [...form.risk_categories, c] : form.risk_categories.filter((x) => x !== c) })}
                  />
                  {c}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="label" htmlFor="inv-risknote">Catatan risiko spesifik</label>
            <textarea id="inv-risknote" className="input" rows={2} required value={form.risk_note} onChange={(e) => setForm({ ...form, risk_note: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="inv-interval">Interval evaluasi (30–365 hari)</label>
            <input id="inv-interval" className="input money" inputMode="numeric" value={form.evaluation_interval_days} onChange={(e) => setForm({ ...form, evaluation_interval_days: e.target.value.replace(/[^\d]/g, '') })} />
          </div>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <MorphButton state={createState} className="w-full" />
        </form>
      </Sheet>

      <Sheet open={!!logInv} onClose={() => setLogInv(null)} title={`Catat setoran — ${logInv?.name ?? ''}`}>
        <form onSubmit={onLog} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="log-period">Bulan</label>
            <input id="log-period" type="month" className="input" required value={logForm.period} onChange={(e) => setLogForm({ ...logForm, period: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="log-status">Status</label>
            <select id="log-status" className="input" value={logForm.status} onChange={(e) => setLogForm({ ...logForm, status: e.target.value })}>
              <option value="sanggup">Sanggup</option>
              <option value="tidak_sanggup">Tidak Sanggup</option>
            </select>
          </div>
          {logForm.status === 'sanggup' ? (
            <div>
              <label className="label" htmlFor="log-amount">Nominal aktual (Rp)</label>
              <input id="log-amount" className="input money" inputMode="numeric" required value={logForm.amount_actual} onChange={(e) => setLogForm({ ...logForm, amount_actual: e.target.value.replace(/[^\d]/g, '') })} />
              {logInv && <p className="mt-1 text-xs text-muted">Target bulanan: {formatRupiah(Number(logInv.monthlyTarget))}</p>}
            </div>
          ) : (
            <>
              <div>
                <label className="label" htmlFor="log-reason">Alasan</label>
                <select id="log-reason" className="input" value={logForm.reason_code} onChange={(e) => setLogForm({ ...logForm, reason_code: e.target.value })}>
                  {reasons.map((r) => (
                    <option key={r.code} value={r.code}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="log-note">Catatan alasan {logForm.reason_code === 'other' ? '(wajib, 5–300 karakter)' : '(opsional)'}</label>
                <textarea id="log-note" className="input" rows={2} maxLength={300} value={logForm.reason_note} onChange={(e) => setLogForm({ ...logForm, reason_note: e.target.value })} />
              </div>
            </>
          )}
          {logError && <p role="alert" className="text-sm text-danger">{logError}</p>}
          <MorphButton state={logState} label="Simpan log" className="w-full" />
        </form>
      </Sheet>

      <Sheet open={!!evalInv} onClose={() => setEvalInv(null)} title={`Evaluasi — ${evalInv?.name ?? ''}`}>
        <form onSubmit={onEval} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="eval-outcome">Hasil evaluasi</label>
            <select id="eval-outcome" className="input" value={evalForm.outcome} onChange={(e) => setEvalForm({ ...evalForm, outcome: e.target.value })}>
              <option value="lanjut">Lanjut</option>
              <option value="ubah">Ubah</option>
              <option value="hentikan">Hentikan</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="eval-notes">Catatan (opsional)</label>
            <textarea id="eval-notes" className="input" rows={3} value={evalForm.notes} onChange={(e) => setEvalForm({ ...evalForm, notes: e.target.value })} />
          </div>
          {evalError && <p role="alert" className="text-sm text-danger">{evalError}</p>}
          <p className="text-xs text-muted">Hasil Hentikan menutup investasi dan menghentikan log baru.</p>
          <MorphButton state={evalState} label="Selesaikan evaluasi" className="w-full" />
        </form>
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
