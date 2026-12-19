# Features — Growth & Wealth OS

## Problem & metrik sukses

Pemasukan pribadi tidak terbagi konsisten, setoran investasi gagal tanpa catatan sebab, dan proyek tidak punya showcase publik.

| Metrik | Target |
|---|---|
| Bulan dengan log setoran tercatat (30 hari pertama s.d. 90 hari) | ≥ 90% |
| Log `tidak_sanggup` yang punya `reason_code` | 100% |
| Selisih Σ 4 pos vs `gross_amount` | Rp 0 |
| p95 `GET` list (≤50 baris) | < 300 ms |

## Modul 1 — Alokasi Pemasukan (60/20/10/10)

**FR-02 Input pemasukan + auto-split** · Must

- Input: `source_name`, `gross_amount`, `received_at`, `note` (opsional).
- Rumus backend (integer rupiah, `floor`):
  - `uang_pokok = floor(g × 60 / 100)`
  - `dana_darurat = floor(g × 20 / 100)`
  - `dana_keinginan = floor(g × 10 / 100)`
  - `uang_dingin = g − uang_pokok − dana_darurat − dana_keinginan` (sisa pembulatan masuk ke Uang Dingin)
- AC: `g = 1.000.001` → `600.000 / 200.000 / 100.000 / 100.001`; `g ≤ 0` atau bukan angka → 422 tanpa menulis baris; Σ 4 pos = `g` selalu.
- Setelah simpan: feedback uang bertambah (chip delta + baris baru, lihat `docs/design.md` §Motion).

**FR-03 Riwayat & saldo per pos** · Must

- Riwayat pemasukan paginasi 50 baris/halaman, urut `received_at desc, created_at desc`.
- Saldo pos `X` = `SUM(alokasi X)` − `SUM(spending_plan_items.amount WHERE fund_source = X AND executed_at IS NOT NULL)`.
- Pemasukan tidak bisa dihapus; koreksi lewat `note`. AC: saldo bisa negatif dan ditampilkan sebagai angka minus, bukan error.

## Modul 2 — Smart Allocation & AI Advisor

**FR-04 Rencana belanja + dampak matematis** · Must

- Input: `cash_on_hand` (>0) + ≥1 item (`name`, `amount` >0, `priority` 1–3, `fund_source` ∈ pokok/darurat/keinginan/dingin).
- Backend menghitung dampak tiap pos: `saldo_pos − Σ item pos`. Status per pos: `cukup` (sisa ≥ 0) atau `kurang` (sisa < 0, tampilkan nominal kekurangan).
- AC: `cash_on_hand` mengikuti Σ saldo 4 pos dikurangi item; 0 item → 422; item bisa ditandai `executed_at` (mengurangi saldo pos di FR-03).

**FR-05 AI-1 narasi strategi pengelolaan kas** · Must

- Titik AI-1 menerima JSON ringkas hasil hitung backend: `{ cash_on_hand, impact: { pokok, darurat, keinginan, dingin }, items: [{ name, amount, priority, fund_source }] }`. Tidak ada data mentah/riwayat dikirim.
- Output JSON schema ketat: `{ summary: string, priorities: string[], risks: string[] }`.
- Cache `sha256` dari input ternormalisasi disimpan di `spending_plans.cache_key`; input identik dalam 24 jam → pakai hasil lama, tidak memanggil AI dan tidak menambah kuota.
- Kuota harian: `AI_DAILY_CAP` (default 2). Habis → fallback.
- Fallback: `ai_recommendation = null`, UI menampilkan dampak deterministik + template statis ("Pos X kurang Rp N; tunda item prioritas 3.").
- AC: AI tidak pernah mengubah angka `impact`; respons tanpa `summary` string → dianggap gagal → fallback; total output `max_tokens = 400`.

## Modul 3 — Tracker Investasi & Evaluasi

**FR-06 CRUD investasi** · Must

- Wajib: `name`, `goal` (tujuan), `horizon_months` (>0), `risk_profile` (`konservatif|moderat|agresif`), `product_type` (`deposito|obligasi|saham|reksadana|emas|kripto`), ≥1 `risk_category` (`likuiditas|pasar|volatilitas|gagal_bayar`), `risk_note` (catatan risiko spesifik, tidak boleh kosong), `monthly_target` (>0), `evaluation_interval_days` (30–365).
- AC: 0 kategori risiko → 422; `horizon_months = 0` → 422; investasi `closed` tidak menerima log baru.

**FR-07 Log setor bulanan** · Must

- Satu log per (investasi, bulan). Input: `status` (`sanggup|tidak_sanggup`), `amount_actual` (≥0).
- `sanggup` → `amount_actual > 0`.
- `tidak_sanggup` → wajib `reason_code` ∈ `emergency_used` (dana darurat terpakai), `unexpected_expense` (pengeluaran mendadak), `income_dropped` (pemasukan turun), `other`; `other` → wajib `reason_note` (teks 5–300 karakter).
- AC: bulan+tahun sama sudah ada → 409; `tidak_sanggup` tanpa `reason_code` → 422.

**FR-08 AI-2 analisis gagal setor** · Should

- Titik AI-2 menerima: `{ reason_code, reason_note, monthly_target, pattern_3m: [{ period, status, amount_actual }] }` (maks 3 baris terakhir; kosong jika belum ada).
- Output JSON schema ketat: `{ summary: string, suggestion: string }` → disimpan di `investment_monthly_logs.ai_analysis`.
- Cache + kuota sama dengan AI-1 (`AI_DAILY_CAP`). Fallback: `ai_analysis = null`, UI tampil template statis berdasarkan `reason_code`.
- AC: log `sanggup` tidak memanggil AI; AI tidak boleh menyarankan angka nominal baru tanpa angka dari `monthly_target`.

**FR-09 Jadwal & riwayat evaluasi berkala** · Must

- Investasi `active` dengan `next_evaluation_at ≤ hari ini` tampil di daftar "Jatuh tempo evaluasi".
- Selesaikan evaluasi: `outcome` (`lanjut|ubah|hentikan`) + `notes` opsional → simpan `completed_at`, `next_evaluation_at += evaluation_interval_days`, buat jadwal notifikasi berikutnya.
- `outcome = hentikan` → `investments.status = 'closed'`.
- AC: menyelesaikan dua kali pada jadwal sama → 409; `completed_at` dan `outcome` selalu terisi bersamaan.

## Modul 4 — Project Showcase (Build in Public)

**FR-10 CRUD proyek + log progress** · Must

- Proyek: `name`, `slug` (unik, `[a-z0-9-]`), `description`, `status` (`idea|building|shipped|paused`), `repo_url`, `demo_url` (opsional, harus http/https), `tech_stack` (≥1 baris), `is_public`.
- Log progress append-only: `content`, `logged_on`.
- AC: slug duplikat → 409; `repo_url` bukan http/https → 422.

**FR-11 Halaman publik showcase** · Must

- `is_public = true` → `published_at` terisi (waktu toggle pertama); `false` → `published_at = null`.
- `GET /public/projects` dan `GET /public/projects/:slug` tanpa login, hanya proyek `is_public = true`; field internal (`user_id`, catatan) tidak pernah keluar.
- Slug non-publik atau tidak ada → 404 (bukan 403, agar tidak membocorkan keberadaan).
- AC: publik hanya menerima `slug, name, description, status, tech_stack[], repo_url, demo_url, logs[]`; `noindex` tidak dipakai — halaman memang untuk diindeks.

## Modul 5 — Sistem Notifikasi Mobile / PWA

**FR-12 Penjadwalan & pengiriman notifikasi** · Must

- Dua tipe: `evaluation_due` (H-1 sebelum `next_evaluation_at`, jam 08.00 zona user) dan `monthly_contribution_prompt` (tanggal 1 tiap bulan, 08.00, teks "Sanggup setor bulan ini?").
- `dedupe_key` unik: `eval:{investment_id}:{next_evaluation_at}` dan `monthly:{YYYY-MM}` → tidak ada kirim ganda.
- Tap notifikasi membuka Bottom Sheet input setoran; jika `tidak_sanggup`, form langsung meminta `reason_code`.
- AC: cron berjalan tiap 15 menit; gagal kirim → `attempts += 1`, maks 3 percobaan lalu status `failed`.

**FR-13 Registrasi perangkat** · Should

- Mobile (Expo push token) dan PWA (Web Push VAPID) mendaftar lewat `POST /devices`.
- AC: token duplikat → perbarui `last_seen_at` (200); token kosong → 422.

## Non-functional

| ID | Aturan |
|---|---|
| NFR-01 | Semua rute dashboard wajib JWT; `user_id = JWT.sub`; akses data milik orang lain/non-ada → 404. |
| NFR-02 | Rate limit API 120 request/menit/IP; login 5 gagal/15 menit → 429. |
| NFR-03 | Password argon2id; access token 15 menit; refresh token httpOnly 30 hari. |
| NFR-04 | Rate limit AI per user: `AI_DAILY_CAP` panggilan sukses (cache miss) per hari. |
| NFR-05 | Layout responsif 390px–1440px; target sentuh ≥44×44px; font input ≥16px. |
| NFR-06 | Aksesibilitas WCAG AA: kontras ≥4.5:1 teks, `aria-label` pada angka yang beranimasi. |
| NFR-07 | Bahasa UI: Indonesia; istilah teknis Inggris dipertahankan. |

## Out-of-scope v1

- Multi-user, registrasi publik, role selain single owner.
- Integrasi mutasi bank / e-wallet otomatis (rekening bank, e-wallet, QRIS).
- Harga saham, reksadana, emas, atau kripto real-time via API eksternal.
- Multi-currency (hanya IDR), OCR struk, import CSV.
- Goals tabungan lain di luar 4 pos.
- Redis, message broker, microservices, multi-region.

## Edge cases

| Kondisi | Perilaku |
|---|---|
| Pemasukan Rp 1 | `0 / 0 / 0 / 1` (sisa ke Uang Dingin) |
| Saldo pos negatif setelah item dieksekusi | Ditampilkan minus + peringatan `kurang` |
| Log setor bulan yang sama | 409, arahkan ke edit log yang ada |
| AI timeout (>15 dtk) / 429 / 5xx / schema invalid | Fallback deterministik, bukan error 500 |
| Kuota harian AI habis | Fallback; sisa kuota tidak bisa ditebus |
| `monthly_contribution_prompt` dikirim tapi log sudah ada bulan itu | Scheduler lewati (cek log dulu) |
| `next_evaluation_at` di masa lalu (app tidak dibuka) | Notifikasi dikirim sekali, `dedupe_key` memakai tanggal lama |
| Proyek di-toggle `is_public` balik ke `false` | `published_at = null`, 404 di publik |

## Traceability

| FR | Flow | Tabel DB | Motion/UI (`docs/design.md`) |
|---|---|---|---|
| FR-01 | Login | `users` | validasi shake |
| FR-02 | Input pemasukan | `income_allocations` | `AnimatedBalance`, chip delta, baris baru |
| FR-03 | Riwayat + saldo | `income_allocations`, `spending_plan_items` | `AnimatedBalance`, stagger list |
| FR-04 | Rencana belanja | `spending_plans`, `spending_plan_items` | Bottom Sheet, MorphSubmit |
| FR-05 | AI-1 | `spending_plans` | skeleton → fade |
| FR-06 | CRUD investasi | `investments`, `investment_risk_categories` | Bottom Sheet |
| FR-07 | Log setor | `investment_monthly_logs` | Bottom Sheet, MorphSubmit, toast |
| FR-08 | AI-2 | `investment_monthly_logs.ai_analysis` | skeleton → fade |
| FR-09 | Evaluasi | `investment_evaluations`, `investments` | Bottom Sheet |
| FR-10 | CRUD proyek | `projects`, `project_stack`, `project_logs` | stagger, MorphSubmit |
| FR-11 | Showcase publik | `projects` (`is_public`) | Lenis + GSAP reveal |
| FR-12 | Notifikasi | `notifications` | tap → Bottom Sheet |
| FR-13 | Push token | `device_tokens` | — |

## Definition of Done

- [ ] Setiap FR di atas punya minimal 1 test/assert dengan angka atau status HTTP eksplisit.
- [ ] DDL `docs/database.md` diterapkan bersih di Postgres kosong (tanpa error, tanpa manual edit).
- [ ] Alur utama bisa diselesaikan di lebar 390px dan 1440px.
- [ ] `prefers-reduced-motion: reduce` mematikan Lenis, roll odometer, dan transisi.
- [ ] Tidak ada panggilan AI yang menerima nominal sebelum backend selesai menghitung dampak.
