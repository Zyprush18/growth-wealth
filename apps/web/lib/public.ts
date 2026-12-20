import { API_URL } from './api';

export interface PublicProject {
  slug: string;
  name: string;
  description: string;
  status: string;
  tech_stack: string[];
  repo_url: string | null;
  demo_url: string | null;
  logs: { content: string; logged_on: string }[];
}

export async function fetchPublicProjects(): Promise<PublicProject[]> {
  try {
    const res = await fetch(`${API_URL}/public/projects`, { next: { revalidate: 60 } });
    if (!res.ok) return [];
    const json = (await res.json()) as { items: PublicProject[] };
    return json.items;
  } catch {
    return [];
  }
}

export async function fetchPublicProject(slug: string): Promise<PublicProject | null> {
  try {
    const res = await fetch(`${API_URL}/public/projects/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
    if (!res.ok) return null;
    const json = (await res.json()) as { project: PublicProject };
    return json.project;
  } catch {
    return null;
  }
}

export const statusLabel: Record<string, string> = {
  idea: 'Ide',
  building: 'Dibangun',
  shipped: 'Rilis',
  paused: 'Jeda',
};

export function formatDateId(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}
