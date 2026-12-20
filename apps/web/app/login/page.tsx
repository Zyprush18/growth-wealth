'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { login } from '@/lib/api';
import { MorphButton } from '@/components/MorphButton';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (state !== 'idle') return;
    setError(null);
    setState('loading');
    try {
      await login(email, password);
      setState('success');
      router.replace('/dashboard');
    } catch (err) {
      setState('idle');
      setError(err instanceof Error ? err.message : 'Login gagal');
      setShake((s) => s + 1);
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-5">
      <div className="w-full max-w-[400px]">
        <Link href="/" className="font-mono text-sm font-medium">
          Growth &amp; Wealth OS
        </Link>
        <h1 className="mt-8 text-[32px] font-semibold">Masuk ke dashboard</h1>
        <p className="mt-2 text-muted">Satu akun pribadi. Data keuangan tidak pernah tampil di halaman publik.</p>
        <form key={shake} onSubmit={onSubmit} className={`mt-8 space-y-4 ${error ? 'shake' : ''}`} noValidate>
          <div>
            <label htmlFor="email" className="label">
              Email
            </label>
            <input
              id="email"
              type="email"
              className="input"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!error}
            />
          </div>
          <div>
            <label htmlFor="password" className="label">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="input"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!error}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <MorphButton state={state} label="Masuk" className="w-full" />
        </form>
      </div>
    </main>
  );
}
