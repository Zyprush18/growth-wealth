# Design System — Growth & Wealth OS

## Arah visual

Editorial / Swiss-clean yang tegas: grid jelas, border 1px, kontras tinggi, angka sebagai elemen utama. Tanpa gradasi neon, tanpa glassmorphism, tanpa card-in-card, tanpa shadow dekoratif.

## Palet (60-30-10)

| Peran | Hex | Porsi | Pemakaian |
|---|---|---|---|
| Paper | `#F5F4F0` | 60% | Latar halaman |
| Ink | `#0A0A0A` | 30% | Teks utama, border tegas, tombol primer |
| Muted | `#5A5852` | (dari 30%) | Label, metadata, line sekunder |
| Accent | `#D9480F` | 10% | Aksi utama, tautan, status aktif, sorotan angka kunci |
| Success | `#1B7F4B` | — | Uang bertambah, status `Sanggup`, `Tersimpan` |
| Danger | `#B42318` | — | Error, saldo `kurang`, `Tidak Sanggup` |
| Line | `#DCD9D0` | — | Border 1px pemisah, hairline tabel |

## Tipografi

- UI: **Inter Tight** (400/500/600/700), heading rapat `letter-spacing: -0.02em`.
- Angka/uang/kode: **JetBrains Mono** 500 dengan `font-variant-numeric: tabular-nums`.
- Skala: `12 / 14 / 16 / 20 / 28 / 40` px; line-height `1.25` untuk heading, `1.5` untuk body.
- Nominal uang selalu format Rupiah titik: `Rp 12.480.000`.

## Komponen

- **iOS-Style Clean Card:** `rounded-2xl` (20–24px), border `1px solid #DCD9D0`, padding 16–20px, latar Paper/putih, flat tanpa shadow berat, whitespace lega.
- **Tombol primer:** Ink `#0A0A0A` teks Paper; sekunder border 1px Ink transparan; tinggi minimum 44px.
- **Input:** border 1px Line, radius 12px, tinggi 44px, font 16px (mencegah zoom iOS), label di atas, error teks Danger 14px.
- **Tabel/list:** baris border-bottom 1px Line, tanpa zebra; kolom angka rata kanan mono.
- **Kartu pos:** 4 kartu (Uang Pokok, Dana Darurat, Dana Keinginan, Uang Dingin), angka mono 28px, label 12px kapital muted.
- **Toast:** bawah tengah, Ink latar, teks Paper, radius 12px, durasi 2,4 dtk.
- **Skeleton:** blok rounded 12px dengan shimmer tipis (opacity 0,6→1), bukan spinner untuk konten halaman.

## Dua tone

| | Dashboard Pribadi | Public Showcase |
|---|---|---|
| Tujuan | Cepat dibaca, padat data | Bernapas, portfolio-grade |
| Kepadatan | Tabel & list rapat, 8px–12px antar baris | Spacing 2×, tiap proyek satu blok lebar |
| Lebar konten | Penuh (max 1200px) | Teks max 680px, grid proyek 2 kolom |
| Animasi | Micro saja (feedback uang, sheet, toast) | Reveal scroll, Lenis, draw chart |
| Nada copy | Langsung, imperatif ("Catat pemasukan") | Ringkas, faktual, tanpa jargon hype ("Sistem absensi RFID berbasis ESP32. 3 sekolah.") |

## Layout responsif

- Desktop ≥1280px: grid 12 kolom, gutter 24px, sidebar kiri 220px.
- Tablet 768–1279px: grid 8 kolom, sidebar dapat dilipat.
- Mobile <768px: 1 kolom, navigasi bawah 4 item, `padding-bottom: env(safe-area-inset-bottom)`.
- Semua target sentuh ≥44×44px; font input ≥16px; tinggi layar penuh `100dvh`.
- Angka panjang (≥9 digit) tidak boleh wrap: `white-space: nowrap` + skala font turun 4px pada kartu sempit.

---

## §Motion

### Prinsip

- **Subtle & crisp:** transisi UI 120–180ms, easing ease-out. Tanpa parallax, tanpa pinning.
- Animasi hanya untuk **feedback** atau **perubahan state**, bukan dekorasi.
- Dashboard tenang dan cepat; animasi besar (scroll reveal, Lenis) hanya di halaman publik.
- Semua animasi mematikan diri saat `prefers-reduced-motion: reduce`: angka & konten langsung tampil final, tanpa putaran/geser.

### Pembagian library

| Library | Dipakai untuk | Tidak dipakai untuk |
|---|---|---|
| **GSAP** | Odometer saldo (`AnimatedBalance`), timeline berurutan, `ScrollTrigger` di halaman publik, drawing garis chart (`strokeDashoffset`) | Micro-interaction tombol/daftar |
| **Motion** (`motion/react`) | Micro-interaction (tombol, kartu, daftar, tab, toast), Bottom Sheet, Morphing Submit Button, `AnimatePresence`, `layout` animation item masuk/keluar | Scroll reveal halaman publik (pakai GSAP) |
| **Lenis** | Smooth scroll **hanya** di halaman publik/showcase | Dashboard (harus native) |

- Satu file token: `lib/motion/tokens.ts` — durasi, easing, spring. Nilai tidak boleh ditulis ulang di komponen.

### Token

| Token | Nilai | Pemakaian |
|---|---|---|
| `fast` | 120ms | hover border/bg, press feedback |
| `base` | 180ms | fade konten, tab |
| `balance` | 900ms | roll odometer (dasar) |
| `digitStep` | 130ms | tambahan per posisi digit (dari kanan) |
| `balanceDown` | 200ms | saldo berkurang (transisi singkat) |
| `delta` | 1300ms | chip delta naik lalu pudar |
| `row` | 350ms | baris transaksi baru masuk |
| `reveal` | 650ms | reveal section publik |
| `sheet` | 260ms | bottom sheet buka/tutup |
| `easeOut` | `cubic-bezier(.16, 1, .3, 1)` (setara `expo.out`) | semua transisi utama |
| `springPress` | stiffness 400, damping 30 | tombol/kartu ditekan |
| `springSheet` | stiffness 320, damping 34 | bottom sheet |

### AnimatedBalance (odometer)

- Komponen reusable untuk nominal uang. Props: `value`, `currency` (default `IDR`), `animateOnMount` (default `true`), `duration` (default `balance`).
- Format Rupiah dengan titik pemisah ribuan (`Rp 12.480.000`), font mono `tabular-nums`, `white-space: nowrap`.
- Setiap digit adalah kolom vertikal berisi `0–9` diulang dua kali; digit berputar maju ke angka tujuan.
- Pemicu:
  a. Mount: semua digit berputar dari `0` ke nilai saldo.
  b. Nilai bertambah: hanya digit yang berubah berputar; jika jumlah digit bertambah, kolom baru ikut muncul.
- Durasi `900ms + 130ms × posisi digit` (digit paling kanan selesai lebih dulu), easing `expo.out`.
- Nilai berkurang: jangan roll berlebihan — transisi singkat 200ms (cross-fade nilai).
- Hanya berputar saat mount dan saat nilai berubah nyata, bukan setiap navigasi route.
- Aksesibilitas: `aria-label="Rp 12.480.000"` (nilai final) pada wrapper; digit visual `aria-hidden="true"`.
- `prefers-reduced-motion: reduce` → render teks final statis.

### Feedback uang bertambah

- **Chip delta** (`+Rp 250.000`): muncul di dekat saldo, naik 12px sambil pudar, total ±1,3 dtk, warna Success. `AnimatePresence` + key per transaksi.
- **Baris transaksi baru:** masuk dari atas (slide 8px + fade 350ms), latar Success tipis (opacity 0,12) selama 1 dtk lalu pudar. Baris lain bergeser halus dengan `layout` dari Motion.

### Bottom Sheet Form (Mobile)

- Semua form input (pemasukan, rencana belanja, catat investasi, alasan gagal setor) muncul dari bawah sebagai Bottom Sheet (half-modal, tinggi default 65%–85% viewport), tidak menutup layar penuh.
- Wajib: drag handle kecil di atas, backdrop redup tipis, swipe-to-dismiss (jarak >120px atau velocity ke bawah), fokus terkunci saat terbuka, `Esc` menutup di desktop.
- Motion: `AnimatePresence` + `springSheet`, hanya `transform: translateY` dan `opacity`. Saat tertutup `pointer-events: none`.
- Desktop: bottom sheet berubah menjadi panel kanan lebar 420px tanpa animasi geser penuh.

### Morphing Submit Button (alur simpan 3 state)

1. **Idle:** teks `Simpan`.
2. **Loading:** tombol menyempit/mengunci (`disabled`), spinner tipis (border 1,5px berputar), teks disembunyikan.
3. **Success:** latar solid Success, ikon centang SVG digambar (`stroke-draw` ±400ms), teks `Tersimpan`, lalu Bottom Sheet menutup otomatis setelah ±800ms.
- Pakai `layout` + `AnimatePresence` dari Motion; perubahan lebar tombol boleh dianimasikan lewat `layout` (bukan animasi `width` manual).
- Error simpan: kembali ke Idle + shake form.

### Micro-interaction lain

- Tombol/kartu interaktif: `scale: 0.97` saat ditekan, kembali dengan `springPress`.
- Hover kartu/baris: ubah warna border atau background 120ms; tanpa mengangkat, tanpa shadow.
- Daftar saat pertama tampil: stagger 30–50ms per item, maksimal 8 item pertama; item ke-9 dst. langsung tampil.
- Loading konten: skeleton shimmer tipis → fade-in konten 150ms. Hindari spinner untuk konten halaman.
- Sukses simpan/transfer: centang digambar (stroke draw ±400ms) lalu toast.
- Error input: shake horizontal ±4px selama 250ms + border berubah ke Danger.
- Chart: garis tergambar dari kiri ke kanan sekali saat pertama terlihat (GSAP `strokeDashoffset`), tidak diulang.

### Halaman publik

- Lenis + GSAP `ScrollTrigger` hanya di route publik (`/`, `/projects`, `/projects/[slug]`).
- Reveal proyek/section: fade + geser 24–32px ke atas, durasi 600–700ms, easing `expo.out`, stagger 100–120ms, trigger sekali (`once: true`).
- Sinkron: `lenis.on('scroll', ScrollTrigger.update)` dan `gsap.ticker.add((t) => lenis.raf(t * 1000))`.
- Cleanup saat unmount: `lenis.destroy()`, `ScrollTrigger.getAll().forEach(t => t.kill())`, hapus listener ticker.

### Aturan teknis

- Hanya animasikan `transform` dan `opacity` (plus `layout` Motion untuk perubahan ukuran item daftar). Jangan animasi `width`, `height`, `top`, `left`, `box-shadow` terus-menerus — agar 60fps di Android.
- Semua komponen feedback uang (`AnimatedBalance`, chip delta, baris transaksi baru, Bottom Sheet, MorphSubmit) harus identik perilakunya di Web Desktop dan Mobile/Android: responsif, tidak wrap, 60fps.
- Bundle: jangan load GSAP/Lenis di route dashboard. GSAP di-dynamic import di `AnimatedBalance` dan halaman publik; Lenis hanya di komponen publik.
- Bersihkan semua tween, ScrollTrigger, dan instance Lenis saat unmount.
- Sediakan helper `usePrefersReducedMotion` dan pakai di semua komponen animasi.
- `prefers-reduced-motion: reduce`: durasi → 0, stagger → 0, Lenis tidak di-init, ScrollTrigger tidak dibuat, animasi angka dilewati.
