'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api } from '@/lib/api';
import { MorphButton } from '@/components/MorphButton';
import { Sheet } from '@/components/Sheet';
import { Toast } from '@/components/Toast';

interface Project {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: string;
  repo_url: string | null;
  demo_url: string | null;
  is_public: boolean;
  published_at: string | null;
  tech_stack: string[];
  logs: { id: string; content: string; logged_on: string }[];
}

const emptyForm = {
  slug: '', name: '', description: '', status: 'idea', repo_url: '', demo_url: '', tech_stack: '', is_public: false,
};

export default function ProjectsPage() {
  const [list, setList] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [submitState, setSubmitState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [logProject, setLogProject] = useState<Project | null>(null);
  const [logContent, setLogContent] = useState('');
  const [logState, setLogState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [logError, setLogError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await api<{ items: Project[] }>('/projects');
    setList(res.items);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : 'Gagal memuat proyek'));
  }, [load]);

  function openCreate() {
    setError(null);
    setEditingId(null);
    setForm(emptyForm);
    setSubmitState('idle');
    setFormOpen(true);
  }

  function openEdit(p: Project) {
    setError(null);
    setEditingId(p.id);
    setForm({
      slug: p.slug,
      name: p.name,
      description: p.description,
      status: p.status,
      repo_url: p.repo_url ?? '',
      demo_url: p.demo_url ?? '',
      tech_stack: p.tech_stack.join(', '),
      is_public: p.is_public,
    });
    setSubmitState('idle');
    setFormOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitState !== 'idle') return;
    setError(null);
    const stack = form.tech_stack.split(',').map((t) => t.trim()).filter(Boolean);
    if (!form.slug.trim() || !form.name.trim() || !form.description.trim()) return setError('Slug, nama, dan deskripsi wajib diisi');
    if (stack.length === 0) return setError('Tech stack minimal 1 item, pisahkan dengan koma');
    const body = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      status: form.status,
      repo_url: form.repo_url.trim() || null,
      demo_url: form.demo_url.trim() || null,
      tech_stack: stack,
      is_public: form.is_public,
    };
    setSubmitState('loading');
    try {
      if (editingId) {
        await api(`/projects/${editingId}`, { method: 'PATCH', body: JSON.stringify(body) });
        setToast('Proyek diperbarui');
      } else {
        await api('/projects', { method: 'POST', body: JSON.stringify(body) });
        setToast('Proyek dibuat');
      }
      setSubmitState('success');
      await load();
      setTimeout(() => { setFormOpen(false); setSubmitState('idle'); }, 800);
    } catch (err) {
      setSubmitState('idle');
      setError(err instanceof Error ? err.message : 'Gagal menyimpan proyek');
    }
  }

  async function togglePublic(p: Project) {
    try {
      await api(`/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ is_public: !p.is_public }) });
      setToast(p.is_public ? 'Proyek disembunyikan dari publik' : 'Proyek tampil di halaman publik');
      await load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Gagal mengubah status publik');
    }
  }

  async function addLog(e: React.FormEvent) {
    e.preventDefault();
    if (!logProject || logState !== 'idle') return;
    setLogError(null);
    if (logContent.trim().length < 1) return setLogError('Isi log wajib diisi');
    setLogState('loading');
    try {
      await api(`/projects/${logProject.id}/logs`, { method: 'POST', body: JSON.stringify({ content: logContent.trim() }) });
      setLogState('success');
      setToast('Log progress ditambahkan');
      setLogContent('');
      await load();
      setTimeout(() => { setLogProject(null); setLogState('idle'); }, 800);
    } catch (err) {
      setLogState('idle');
      setLogError(err instanceof Error ? err.message : 'Gagal menambah log');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Modul 4</p>
          <h1 className="text-[28px] font-semibold md:text-[32px]">Proyek</h1>
          <p className="mt-1 max-w-[620px] text-sm text-muted">Proyek dengan status publik tampil di halaman showcase tanpa login. Field internal tidak pernah dikirim ke publik.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          Tambah proyek
        </button>
      </div>

      {!list ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="skeleton h-40 w-full" />
          <div className="skeleton h-40 w-full" />
        </div>
      ) : list.length === 0 ? (
        <div className="card text-muted">Belum ada proyek. Tambahkan proyek lalu tandai publik agar muncul di showcase.</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {list.map((p, i) => (
            <motion.article key={p.id} initial={i < 8 ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04, duration: 0.35 }} className="card space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-semibold">{p.name}</h2>
                  <p className="font-mono text-xs text-muted">/{p.slug}</p>
                </div>
                <span className={`chip shrink-0 ${p.is_public ? 'border-success text-success' : ''}`}>{p.is_public ? 'Publik' : 'Privat'}</span>
              </div>
              <p className="text-sm text-muted">{p.description}</p>
              <p className="font-mono text-xs text-muted">{p.tech_stack.join(' / ')}</p>
              <p className="text-xs text-muted">Status: {p.status} · {p.logs.length} log progress</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-secondary" onClick={() => { setLogError(null); setLogState('idle'); setLogContent(''); setLogProject(p); }}>
                  Tambah log
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => openEdit(p)}>
                  Edit
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => togglePublic(p)}>
                  {p.is_public ? 'Sembunyikan' : 'Jadikan publik'}
                </button>
                {p.is_public && (
                  <a href={`/projects/${p.slug}`} target="_blank" rel="noreferrer noopener" className="btn btn-secondary">
                    Lihat publik
                  </a>
                )}
              </div>
            </motion.article>
          ))}
        </div>
      )}

      <Sheet open={formOpen} onClose={() => setFormOpen(false)} title={editingId ? 'Edit proyek' : 'Tambah proyek'}>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="p-name">Nama</label>
              <input id="p-name" className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="p-slug">Slug</label>
              <input id="p-slug" className="input font-mono" required value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} placeholder="absensi-rfid"/>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="p-desc">Deskripsi</label>
            <textarea id="p-desc" className="input" rows={3} required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}/>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="p-status">Status</label>
              <select id="p-status" className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="idea">Ide</option>
                <option value="building">Dibangun</option>
                <option value="shipped">Rilis</option>
                <option value="paused">Jeda</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="p-stack">Tech stack (pisah koma)</label>
              <input id="p-stack" className="input" required value={form.tech_stack} onChange={(e) => setForm({ ...form, tech_stack: e.target.value })} placeholder="Next.js, ESP32, MQTT"/>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="p-repo">Repo URL (http/https, opsional)</label>
            <input id="p-repo" type="url" className="input" value={form.repo_url} onChange={(e) => setForm({ ...form, repo_url: e.target.value })}/>
          </div>
          <div>
            <label className="label" htmlFor="p-demo">Demo URL (http/https, opsional)</label>
            <input id="p-demo" type="url" className="input" value={form.demo_url} onChange={(e) => setForm({ ...form, demo_url: e.target.value })}/>
          </div>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input type="checkbox" checked={form.is_public} onChange={(e) => setForm({ ...form, is_public: e.target.checked })}/>
            Tampilkan di halaman showcase publik
          </label>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <MorphButton state={submitState} className="w-full" />
        </form>
      </Sheet>

      <Sheet open={!!logProject} onClose={() => setLogProject(null)} title={`Log progress — ${logProject?.name ?? ''}`}>
        <form onSubmit={addLog} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="log-content">Progress</label>
            <textarea id="log-content" className="input" rows={4} maxLength={500} required value={logContent} onChange={(e) => setLogContent(e.target.value)} placeholder="Apa yang selesai hari ini"/>
          </div>
          {logError && <p role="alert" className="text-sm text-danger">{logError}</p>}
          <MorphButton state={logState} label="Simpan log" className="w-full" />
        </form>
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
