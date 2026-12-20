# Growth & Wealth OS

Aplikasi pribadi untuk mengatur uang masuk, merencanakan belanja, mencatat investasi, dan memamerkan proyek yang sedang dibangun ke publik. Setiap pemasukan langsung dibagi otomatis ke empat pos (60/20/10/10), pengeluaran dicek dampaknya ke pos-pos itu, dan setoran investasi bulanan tercatat lengkap dengan alasannya bila tidak sanggup. Tersedia sebagai dashboard Web pribadi, halaman showcase publik, dan PWA/Mobile untuk notifikasi.

## Masalah yang dijawab

- Pemasukan sering habis tanpa pembagian yang konsisten.
- Setoran investasi gagal tanpa catatan sebab, sehingga pola masalah tidak terlihat.
- Proyek yang dikerjakan tidak terlihat oleh calon klien atau rekruter.

## Fitur

### 1. Alokasi Pemasukan 60/20/10/10

Catat pemasukan, sistem membaginya otomatis:

| Pos | Porsi | Fungsi |
|---|---|---|
| Uang Pokok | 60% | Kebutuhan hidup |
| Dana Darurat | 20% | Bantalan keuangan |
| Dana Keinginan | 10% | Hiburan & keinginan |
| Uang Dingin | 10% | Modal investasi |

Contoh: pemasukan `Rp 10.000.000` → `Rp 6.000.000` Pokok, `Rp 2.000.000` Darurat, `Rp 1.000.000` Keinginan, `Rp 1.000.000` Uang Dingin. Sisa pembulatan masuk ke Uang Dingin sehingga total selalu pas. Riwayat pemasukan dan sisa saldo tiap pos bisa dilihat kapan saja.

### 2. Smart Allocation & AI Advisor

Masukkan jumlah uang yang sedang dipegang dan daftar barang yang ingin dibeli. Sistem mengecek dampaknya ke tiap pos secara matematis (cukup atau kurang, berapa rupiah), lalu memberi saran prioritas dan strategi pengelolaan lewat AI.

### 3. Tracker Investasi & Evaluasi

Catat investasi dengan tujuan, jangka waktu, profil risiko (konservatif/moderat/agresif), produk (Deposito, Obligasi, Saham, Reksadana, Emas, Kripto), kategori risiko (likuiditas, pasar, volatilitas, gagal bayar), catatan risiko spesifik, dan jadwal evaluasi berkala.

Setiap bulan catat setoran: **Sanggup** (dengan nominal aktual) atau **Tidak Sanggup**. Bila Tidak Sanggup, alasan wajib diisi (dana darurat terpakai, pengeluaran mendadak, pemasukan turun, atau lainnya) untuk dianalisis AI dan dievaluasi.

### 4. Project Showcase (Build in Public)

Catat proyek yang sedang atau sudah dikerjakan: nama, deskripsi, tech stack, link repo/demo, status, dan log progress. Aktifkan `is_public` agar proyek tampil di halaman publik yang bisa dibuka tanpa login — magnet untuk peluang kerja dan klien.

### 5. Notifikasi

Pengingat jadwal evaluasi investasi dan prompt bulanan "Sanggup setor bulan ini?" di HP/PWA. Jika jawabannya tidak, aplikasi langsung meminta alasan setoran.

## Alur singkat

1. Catat pemasukan → saldo 4 pos bertambah otomatis.
2. Cek uang di tangan + rencana belanja → lihat pos mana yang terdampak → ikuti saran prioritas.
3. Catat setoran investasi bulan ini → isi alasan bila tidak sanggup.
4. Selesaikan evaluasi berkala → tentukan lanjut, ubah, atau hentikan.
5. Tandai proyek `is_public` → bagikan halaman showcase publik.

## Platform

- **Web dashboard** — pencatatan lengkap dan pengelolaan data pribadi.
- **Halaman publik** — showcase proyek tanpa login.
- **PWA/Mobile** — catat cepat dan terima notifikasi.

## Prinsip

- Semua perhitungan uang (pembagian pos, sisa pembulatan, dampak belanja, saldo) dihitung deterministik di backend.
- AI hanya memberi narasi dan saran; tidak menghitung ulang nominal atau persentase.
- Satu akun pribadi; data keuangan tidak pernah terbuka ke publik.

## Batas versi 1

Belum ada integrasi mutasi bank/e-wallet otomatis, harga saham/kripto real-time, multi-user, atau multi-currency.

## Status

API (`apps/api`, Fastify + Prisma) dan Web (`apps/web`, Next.js 15 + PWA) sudah dibangun. Mobile Expo belum.

### Menjalankan lokal

1. Salin `.env.example` ke `.env`, isi `DATABASE_URL`, `DIRECT_URL` (boleh sama), `JWT_SECRET`, `JWT_REFRESH_SECRET`; isi variabel AI hanya bila ingin saran AI aktif (tanpa itu UI memakai fallback deterministik).
2. `npm install`
3. `npm run db:migrate`
4. `npm run db:seed -w @gwo/api -- <email> <password-min-8-karakter>`
5. `npm run dev:api` (port 3001) dan `npm run dev:web` (port 3000)
6. Buka `http://localhost:3000/login`

Panggilan AI: `npm run test` menjalankan unit test rumus uang.
