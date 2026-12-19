# Infrastructure — Growth & Wealth OS

Prinsip: **1 backend API + 1 database** melayani Web (Next.js + PWA) dan Mobile (Expo). Tanpa Redis, tanpa microservices, tanpa broker. Biaya minimum: Neon free/starter + 1 host API kecil (Railway/Fly.io) + Vercel (web).

## Stack

| Lapisan | Pilihan | Alasan |
|---|---|---|
| Web + PWA | Next.js 15 (App Router), deploy Vercel | Halaman publik (`/`, `/projects`, `/projects/[slug]`) statis/ISR; dashboard client-side ke API |
| Mobile | Expo (React Native) + EAS Build | FCM/APNs lewat Expo Push tanpa server sendiri |
| API | Fastify + TypeScript, Zod untuk validasi | Ringan (~10 MB RAM), 1 proses, port 3001 |
| DB | PostgreSQL Neon + Prisma | 1 DB untuk semua; `DATABASE_URL` pooled untuk runtime, `DIRECT_URL` untuk migrasi |
| Auth | Email + password argon2id, JWT access 15 menit, refresh 30 hari httpOnly cookie (web) / SecureStore (mobile) | Single-user, tanpa layanan auth pihak ketiga |
| Scheduler | `node-cron` di proses API (tiap 15 menit) + `CRON_SECRET` | Tidak perlu worker terpisah |

```
[Web PWA (Next.js)] ─┐
                     ├─► [Fastify API :3001] ─► [Neon Postgres]
[Expo Mobile] ───────┘         │
                               ├─► [OpenAI-compatible AI API]
                               ├─► [Expo Push API] ─► FCM/APNs
                               └─► [Web Push VAPID] ─► browser
```

## Push notification (Modul 5)

| Kanal | Cara kirim | Tabel |
|---|---|---|
| Mobile (Android/iOS) | Expo Push API `POST https://exp.host/--/api/v2/push/send` dengan `Host`/ExpoPushToken dari `device_tokens.channel = 'expo'` | `device_tokens`, `notifications` |
| PWA | `web-push` library dengan VAPID keys ke endpoint di `device_tokens.token`, kunci `auth_keys` (p256dh, auth) | `device_tokens`, `notifications` |

- Registrasi: `POST /devices` (token, channel, auth_keys) → upsert by `token`.
- Payload ringan: `{ type, title, body, url }`; tap `monthly_contribution_prompt` → buka Bottom Sheet catat setoran (jika `tidak_sanggup`, form langsung minta `reason_code`).
- Kanal gagal (token dicabut/410) → hapus baris token; `notifications.attempts += 1`, status `failed` setelah 3 percobaan.

### Penjadwalan (cron tiap 15 menit)

```mermaid
flowchart LR
  A[cron 15 mnt] --> B{evaluasi H-1?}
  B -- ya --> C[INSERT notifications] --> D[push Expo / Web VAPID]
  A --> E{tgl 1 bln & belum ada log bln ini?}
  E -- ya --> F[INSERT dedupe monthly:YYYY-MM] --> G[push prompt setor]
  D --> H{berhasil?}
  G --> H
  H -- ya --> I[status=sent, sent_at=now]
  H -- tidak --> J[attempts+1; >=3 → failed]
```

- `dedupe_key`: `eval:{investment_id}:{next_evaluation_at}` dan `monthly:{YYYY-MM}` → `ON CONFLICT (dedupe_key) DO NOTHING`; tidak ada notif ganda walau cron overlap.
- Zona waktu user dari `users.timezone`; "jam 08.00" berarti `scheduled_at` dihitung dari zona tersebut.
- Prompt bulanan hanya dibuat bila bulan berjalan belum punya `investment_monthly_logs` untuk investasi `active`.
- `CRON_SECRET` melindungi endpoint `POST /internal/cron` bila cron dijalankan platform (Vercel Cron / GitHub Actions) alih-alih `node-cron`.

## Integrasi API AI

Dua titik panggilan, keduanya menerima **JSON hasil hitung backend** (bukan data mentah):

| Titik | Asal | Input | Output (JSON schema ketat) | Disimpan di |
|---|---|---|---|---|
| AI-1 Smart Allocation (Modul 2) | `POST /spending-plans/:id/advice` | `{cash_on_hand, impact:{pokok,darurat,keinginan,dingin}, items:[{name,amount,priority,fund_source}]}` | `{summary: string, priorities: string[], risks: string[]}` | `spending_plans.ai_recommendation` |
| AI-2 Analisis gagal setor (Modul 3) | otomatis setelah log `tidak_sanggup` | `{reason_code, reason_note, monthly_target, pattern_3m:[{period,status,amount_actual}]}` | `{summary: string, suggestion: string}` | `investment_monthly_logs.ai_analysis` |

### Wrapper (satu modul, `src/ai/advice.ts`)

1. **Cache dulu:** `cache_key = sha256(JSON.stringify(normalizedInput) + promptVersion)`. Cari baris dengan `cache_key` sama dalam 24 jam → kembalikan hasil lama, **tidak** memanggil API, **tidak** menambah kuota.
2. **Cek kuota:** jumlah panggilan sukses hari ini (zona user) = `COUNT(*)` baris yang `ai_*` terisi `NOT NULL` dan `created_at::date = today`. Jika ≥ `AI_DAILY_CAP` → fallback.
3. **Panggil API:** endpoint OpenAI-compatible (`AI_BASE_URL` + `/chat/completions`), body `model: AI_MODEL`, `max_tokens: 400`, `temperature: 0.2`, `response_format: { type: 'json_schema', json_schema: {...}, strict: true }`. System prompt pendek: "Kamu penasihat keuangan. Nominal & persentase sudah dihitung backend; jangan hitung ulang atau mengarang angka. Balas JSON sesuai schema."
4. **Validasi output:** parse JSON, cek tipe tiap field; gagal → dianggap error.
5. **Fallback deterministik** (timeout 15 dtk, 429, 5xx, schema invalid, kuota penuh): simpan `ai_recommendation = null` / `ai_analysis = null`; UI menampilkan angka dampak + template statis per alasan.
6. **Rate limit aplikasi:** `AI_DAILY_CAP` (env, default `2`) per user per hari; juga batasi 1 panggilan AI per request dan tolak paralel dengan lock per user di memori proses.

- API key **hanya** di server; tidak pernah dikirim ke web/mobile.
- Prompt disimpan sebagai konstanta berversi (`PROMPT_VERSION`) agar invalidasi cache terkendali.
- Log hanya metadata (`model`, `tokens`, durasi), tidak pernah menyimpan salinan API key atau seluruh payload ke log.

## Environment variables

Tanpa nilai rahasia di repo. Salin ke `.env` lokal / set di dashboard host.

| Nama | Dipakai | Keterangan |
|---|---|---|
| `DATABASE_URL` | API (runtime) | Neon pooled connection string |
| `DIRECT_URL` | Prisma migrate | Neon direct connection string |
| `JWT_SECRET` | API | Sign access token (15 menit) |
| `JWT_REFRESH_SECRET` | API | Sign refresh token (30 hari) |
| `APP_URL` | API | Origin web untuk CORS & link notifikasi |
| `AI_BASE_URL` | API | Base URL OpenAI-compatible (mis. `https://api.openai.com/v1`) |
| `AI_API_KEY` | API | Kunci API AI |
| `AI_MODEL` | API | Nama model (mis. `gpt-4o-mini`) |
| `AI_DAILY_CAP` | API | Batas panggilan AI sukses per user per hari; default `2` produksi, naikkan saat dev/testing |
| `VAPID_PUBLIC_KEY` | API + Web | Kunci publik Web Push |
| `VAPID_PRIVATE_KEY` | API | Kunci privat Web Push |
| `VAPID_SUBJECT` | API | `mailto:` kontak VAPID |
| `EXPO_ACCESS_TOKEN` | API | Token Expo Push (opsional bila push tanpa enhanced security) |
| `CRON_SECRET` | API | Header `x-cron-secret` untuk endpoint cron eksternal |
| `NEXT_PUBLIC_API_URL` | Web | URL API untuk browser |
| `EXPO_PUBLIC_API_URL` | Mobile | URL API untuk Expo |

## Deploy & operasional

- Web: Vercel (build Next.js); halaman publik di-revalidate saat proyek `is_public` berubah (`revalidatePath('/projects')`).
- API: Railway/Fly, 1 instance, healthcheck `GET /health` (tanpa DB) dan `GET /health/db`.
- DB: Neon; migrasi Prisma dijalankan lewat `DIRECT_URL` sebelum deploy API.
- Neon free tier auto-suspend → panggilan pertama bisa lambat; healthcheck DB berkala atau upgrade kecil bila p95 > 300 ms.
- Backup: Neon point-in-time recovery; tidak ada backup file lokal.
