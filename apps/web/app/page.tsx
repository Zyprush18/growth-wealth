import Link from 'next/link';
import { PublicMotion } from '@/components/PublicMotion';
import { fetchPublicProjects, statusLabel } from '@/lib/public';

export const revalidate = 60;

const pos = [
  { name: 'Uang Pokok', pct: '60%', desc: 'Kebutuhan hidup bulanan.' },
  { name: 'Dana Darurat', pct: '20%', desc: 'Bantalan saat pemasukan berhenti.' },
  { name: 'Dana Keinginan', pct: '10%', desc: 'Hiburan dan keinginan tanpa rasa bersalah.' },
  { name: 'Uang Dingin', pct: '10%', desc: 'Modal investasi jangka panjang.' },
];

export default async function HomePage() {
  const projects = await fetchPublicProjects();
  return (
    <PublicMotion>
      <div className="mx-auto max-w-[1200px] px-5">
        <header className="flex min-h-16 items-center justify-between border-b border-line">
          <span className="font-mono text-sm font-medium tracking-tight">Growth &amp; Wealth OS</span>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/projects" className="underline-offset-4 hover:underline">
              Showcase
            </Link>
            <Link href="/login" className="btn btn-secondary !min-h-[44px] !px-4 text-sm">
              Masuk
            </Link>
          </nav>
        </header>

        <section className="grid gap-10 py-16 md:grid-cols-12 md:py-28">
          <div className="md:col-span-8" data-reveal>
            <p className="label">Catatan keuangan pribadi</p>
            <h1 className="max-w-[680px] text-[40px] font-semibold leading-[1.1] md:text-[56px]">
              Pemasukan dibagi 60/20/10/10 sebelum sempat habis.
            </h1>
            <p className="mt-6 max-w-[560px] text-lg text-muted">
              Setiap rupiah masuk langsung tercatat ke empat pos. Rencana belanja dihitung dampaknya per pos, setoran investasi dicatat lengkap dengan alasannya, dan proyek yang dikerjakan tampil di halaman publik ini.
            </p>
          </div>
        </section>

        <section className="border-t border-line py-12" data-reveal>
          <h2 className="text-2xl font-semibold">Empat pos, satu rumus</h2>
          <p className="mt-2 max-w-[560px] text-muted">Pembagian dihitung backend dengan integer rupiah. Sisa pembulatan selalu masuk ke Uang Dingin, jadi jumlahnya selalu pas.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {pos.map((p) => (
              <div key={p.name} className="card">
                <p className="label">{p.name}</p>
                <p className="money text-[28px] font-medium">{p.pct}</p>
                <p className="mt-2 text-sm text-muted">{p.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-line py-12" data-reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold">Proyek yang sedang dibangun</h2>
              <p className="mt-2 text-muted">Catatan progress ditulis apa adanya: tanggal, keputusan, hasil.</p>
            </div>
            <Link href="/projects" className="btn btn-secondary">
              Semua proyek
            </Link>
          </div>
          {projects.length === 0 ? (
            <p className="mt-8 border-t border-line pt-8 text-muted">Belum ada proyek publik. Proyek yang ditandai publik akan muncul di sini.</p>
          ) : (
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              {projects.slice(0, 4).map((p) => (
                <Link key={p.slug} href={`/projects/${p.slug}`} className="card block transition-colors duration-150 hover:border-ink" data-reveal>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-xl font-semibold">{p.name}</h3>
                    <span className="chip">{statusLabel[p.status] ?? p.status}</span>
                  </div>
                  <p className="mt-3 line-clamp-3 text-muted">{p.description}</p>
                  <p className="mt-4 font-mono text-xs text-muted">{p.tech_stack.join(' / ')}</p>
                </Link>
              ))}
            </div>
          )}
        </section>

        <footer className="flex flex-col gap-3 border-t border-line py-10 text-sm text-muted md:flex-row md:items-center md:justify-between">
          <span>Growth &amp; Wealth OS</span>
          <span>Dashboard pribadi. Halaman ini publik.</span>
        </footer>
      </div>
    </PublicMotion>
  );
}
