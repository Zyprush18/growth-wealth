# AGENTS.md — Growth & Wealth OS

Aplikasi pribadi single-user: dashboard keuangan 5 modul (alokasi pemasukan 60/20/10/10, smart allocation + AI advisor, tracker investasi + evaluasi bulanan, project showcase, notifikasi) untuk Web + PWA, plus halaman publik showcase proyek tanpa login. Satu backend API, satu database. Semua rumus uang dihitung deterministik di backend; AI hanya menyusun narasi.

## Aturan kerja

- Minimal diff, hemat token: grep/glob dulu, baca seksi file yang perlu saja. Jangan dump file besar.
- Anti-AI-slop: tanpa placeholder (`TBD`, `N/A`, `dst.`), tanpa fitur di luar `docs/features.md`, tanpa klise copy ("seamless", "unlock", "revolusioner").
- **Rumus keuangan wajib deterministik di backend** (pembagian 60/20/10/10, sisa pembulatan, dampak pos, saldo per pos). **AI DILARANG menghitung ulang nominal atau persentase** — ia hanya menerima JSON hasil hitung backend dan mengembalikan narasi.
- Batas harian AI: env `AI_DAILY_CAP` (default `2` di produksi; naikkan via env saat dev/testing, tanpa ubah kode). Panggilan yang kena cache tidak dihitung kuota.
- AI timeout / kuota habis / output tidak lolos schema → fallback deterministik (`ai_recommendation = null`), UI tetap menampilkan angka dari backend.
- UI & motion konsisten di Web Desktop dan Mobile/Android: hanya animasikan `transform`/`opacity`, target sentuh ≥44px, input ≥16px, `100dvh` + `env(safe-area-inset-*)`.
- `prefers-reduced-motion: reduce` → durasi 0, tanpa Lenis, tanpa roll odometer (nilai final langsung).
- Secret hanya di env server; jangan pernah membaca/menulis `.env` asli, pakai `.env.example`.
- Tanpa Redis, tanpa microservices, tanpa multi-user, tanpa registrasi publik.

## Tabel routing dokumen

Baca hanya file yang relevan dengan tugas:

| Kalau mengerjakan… | Baca |
|---|---|
| Scope fitur, user flow, FR/AC, edge case, batas MVP, alasan gagal setor, titik integrasi AI | `docs/features.md` |
| Warna, tipografi, komponen, layout responsif, §Motion (token, AnimatedBalance, Bottom Sheet, MorphSubmit) | `docs/design.md` |
| Tabel, kolom, enum (`reason_code` dll.), constraint, index, DDL Postgres, query saldo | `docs/database.md` |
| Stack, 1 API + 1 DB, env var, cron, push notification, wrapper AI (cache, kuota, fallback) | `docs/infrastructure.md` |
