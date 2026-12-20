import Link from 'next/link';
import type { Metadata } from 'next';
import { PublicMotion } from '@/components/PublicMotion';
import { fetchPublicProjects, statusLabel } from '@/lib/public';

export const revalidate = 60;
export const metadata: Metadata = { title: 'Showcase — Growth & Wealth OS' };

export default async function ProjectsPage() {
  const projects = await fetchPublicProjects();
  return (
    <PublicMotion>
      <div className="mx-auto max-w-[1200px] px-5">
        <header className="flex min-h-16 items-center justify-between border-b border-line">
          <Link href="/" className="font-mono text-sm font-medium">
            Growth &amp; Wealth OS
          </Link>
          <Link href="/" className="text-sm underline-offset-4 hover:underline">
            Beranda
          </Link>
        </header>
        <main className="py-14">
          <p className="label">Showcase</p>
          <h1 className="text-[40px] font-semibold leading-tight">Proyek</h1>
          <p className="mt-4 max-w-[560px] text-muted">Daftar proyek yang dibuka untuk publik, lengkap dengan log progress-nya.</p>

          {projects.length === 0 ? (
            <p className="mt-12 border-t border-line pt-8 text-muted">Belum ada proyek publik.</p>
          ) : (
            <div className="mt-12 grid gap-8 md:grid-cols-2">
              {projects.map((p) => (
                <article key={p.slug} className="card" data-reveal>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-2xl font-semibold">
                      <Link href={`/projects/${p.slug}`} className="underline-offset-4 hover:underline">
                        {p.name}
                      </Link>
                    </h2>
                    <span className="chip shrink-0">{statusLabel[p.status] ?? p.status}</span>
                  </div>
                  <p className="mt-3 text-muted">{p.description}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {p.tech_stack.map((t) => (
                      <span key={t} className="chip font-mono">
                        {t}
                      </span>
                    ))}
                  </div>
                  <div className="mt-5 flex gap-4 text-sm">
                    {p.repo_url && (
                      <a href={p.repo_url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
                        Repo
                      </a>
                    )}
                    {p.demo_url && (
                      <a href={p.demo_url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
                        Demo
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>
      </div>
    </PublicMotion>
  );
}
