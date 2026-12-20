import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Growth & Wealth OS',
    short_name: 'Wealth OS',
    description: 'Dashboard keuangan pribadi: alokasi 60/20/10/10, rencana belanja, investasi, showcase proyek.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#F5F4F0',
    theme_color: '#F5F4F0',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
