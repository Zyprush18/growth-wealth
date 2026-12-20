import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PublicMotion } from '@/components/PublicMotion';
import { fetchPublicProject, formatDateId, statusLabel } from '@/lib/public';

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const project = await fetchPublicProject(slug);
  if (!project) return { title: 'Proyek tidak ditemukan — Growth & Wealth OS' };
  return { title: `${project.name} — Growth & Wealth OS`, description: project.description };
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await fetchPublicProject(slug);
  if (!project) notFound();

  return (
    <PublicMotion>
      <div className="mx-auto max-w-[1200px] px-5">
        <header className="flex min-h-16 items-center justify-between border-b border-line">
          <Link href="/" className="font-mono text-sm font-medium">
            Growth &amp; Wealth OS
          </Link>
          <Link href="/projects" className="text-sm underline-offset-4 hover:underline">
            Semua proyek
          </Link>
        </header>
        <main className="max-w-[680px] py-14">
          <div data-reveal>
            <div className="flex items-center gap-3">
              <span className="chip">{statusLabel[project.status] ?? project.status}</span>
              <span className="font-mono text-xs text-muted">/{project.slug}</span>
            </div>
            <h1 className="mt-4 text-[40px] font-semibold leading-tight">{project.name}</h1>
            <p className="mt-5 text-lg text-muted">{project.description}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {project.tech_stack.map((t) => (
                <span key={t} className="chip font-mono">
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-6 flex gap-5 text-sm">
              {project.repo_url && (
                <a href={project.repo_url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
                  Repo
                </a>
              )}
              {project.demo_url && (
                <a href={project.demo_url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
                  Demo
                </a>
              )}
            </div>
          </div>

          <section className="mt-14 border-t border-line pt-8" data-reveal>
            <h2 className="text-2xl font-semibold">Log progress</h2>
            {project.logs.length === 0 ? (
              <p className="mt-4 text-muted">Belum ada log progress.</p>
            ) : (
              <ol className="mt-6 space-y-6">
                {project.logs.map((log, i) => (
                  <li key={i} className="border-b border-line pb-6 last:border-b-0">
                    <time className="font-mono text-xs text-muted" dateTime={log.logged_on}>
                      {formatDateId(log.logged_on)}
                    </time>
                    <p className="mt-2">{log.content}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>
      </div>
    </PublicMotion>
  );
}
