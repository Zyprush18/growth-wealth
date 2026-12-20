'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Toast } from '@/components/Toast';

interface NotificationRow {
  id: string;
  type: string;
  payload: { title?: string; body?: string; url?: string };
  scheduledAt: string;
  sentAt: string | null;
  readAt: string | null;
  status: string;
}

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await api<{ items: NotificationRow[] }>('/notifications');
    setItems(res.items);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : 'Gagal memuat notifikasi'));
  }, [load]);

  async function enablePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setError(null);
    try {
      if (!VAPID_PUBLIC_KEY) {
        throw new Error('NEXT_PUBLIC_VAPID_PUBLIC_KEY belum diset di web');
      }
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Browser ini tidak mendukung Web Push');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Izin notifikasi ditolak');
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error('Langganan push tidak lengkap');
      await api('/devices', {
        method: 'POST',
        body: JSON.stringify({
          channel: 'webpush',
          token: json.endpoint,
          auth_keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        }),
      });
      setToast('Perangkat ini terdaftar untuk notifikasi');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan perangkat');
    } finally {
      setPushBusy(false);
    }
  }

  async function markRead(id: string) {
    try {
      await api(`/notifications/${id}/read`, { method: 'PATCH' });
      await load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Gagal menandai dibaca');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Modul 5</p>
          <h1 className="text-[28px] font-semibold md:text-[32px]">Notifikasi</h1>
          <p className="mt-1 max-w-[620px] text-sm text-muted">Pengingat evaluasi H-1 dan prompt setoran tanggal 1 pukul 08.00 zona waktu akun. Cron berjalan tiap 15 menit dan tidak mengirim ganda.</p>
        </div>
        <button type="button" className="btn btn-primary" disabled={pushBusy} onClick={enablePush}>
          {pushBusy ? 'Mendaftarkan…' : 'Aktifkan di browser ini'}
        </button>
      </div>

      {error && <p role="alert" className="card border-danger text-danger">{error}</p>}

      <section className="card">
        <h2 className="text-xl font-semibold">Riwayat notifikasi</h2>
        {!items ? (
          <div className="mt-4 space-y-3">
            <div className="skeleton h-14 w-full" />
            <div className="skeleton h-14 w-full" />
          </div>
        ) : items.length === 0 ? (
          <p className="mt-4 text-muted">Belum ada notifikasi. Notifikasi muncul saat jadwal evaluasi H-1 atau tanggal 1 bulan berjalan.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {items.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <p className={`font-medium ${n.readAt ? 'text-muted' : ''}`}>{n.payload.title ?? n.type}</p>
                  <p className="text-sm text-muted">{n.payload.body ?? ''}</p>
                  <p className="mt-1 font-mono text-xs text-muted">{new Date(n.scheduledAt).toLocaleString('id-ID')} · {n.status}</p>
                </div>
                {!n.readAt && (
                  <button type="button" className="btn btn-secondary" onClick={() => markRead(n.id)}>
                    Tandai dibaca
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
