'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  KeyRound,
} from 'lucide-react';
import { loginAdmin } from '@/services/auth';
import { getBarberConfig } from '@/services/settings';
import BrandLogo from '@/components/BrandLogo';
import { APP_NAME } from '@/lib/brand';
import { BarberConfig } from '@/types/database';

export default function BarberLoginPage() {
  const router = useRouter();
  const [barberConfig, setBarberConfig] = useState<BarberConfig | null>(null);

  useEffect(() => {
    getBarberConfig().then(setBarberConfig).catch(() => {});
  }, []);

  const brandName = barberConfig?.business_name?.trim() || APP_NAME;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identifier.trim()) {
      setError('Por favor ingresa tu Correo, Usuario o Cédula.');
      return;
    }

    if (!password) {
      setError('Por favor ingresa tu contraseña.');
      return;
    }

    setIsLoading(true);

    try {
      const result = await loginAdmin(identifier, password);

      if (result.success) {
        // Redirection based on role (superadmin -> /superadmin, barber/admin -> /dashboard)
        const target = result.redirectTo || (result.admin?.role === 'superadmin' ? '/superadmin' : '/dashboard');
        router.push(target);
        router.refresh();
      } else {
        setError(result.error || 'Credenciales inválidas. Revisa tus datos e intenta nuevamente.');
        setIsLoading(false);
      }
    } catch (err: any) {
      console.error('Login error:', err);
      setError('Ocurrió un error al procesar el inicio de sesión. Inténtalo de nuevo.');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col justify-between py-10 px-4 sm:px-6 selection:bg-amber-500 selection:text-neutral-950">
      {/* Top Navbar / Brand */}
      <header className="max-w-md w-full mx-auto flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 group">
          <BrandLogo
            logoUrl={barberConfig?.logo_url}
            businessName={brandName}
            size="md"
            className="group-hover:scale-105 transition"
          />
          <span className="font-extrabold text-base tracking-tight text-white group-hover:text-amber-400 transition">
            {brandName}
          </span>
        </Link>

        <Link
          href="/agendar"
          className="text-xs text-neutral-400 hover:text-white transition flex items-center gap-1"
        >
          Vista Clientes
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </header>

      {/* Main Login Card */}
      <main className="max-w-md w-full mx-auto my-auto py-6">
        <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl backdrop-blur">
          {/* Header */}
          <div className="text-center space-y-2.5">
            <div className="flex justify-center mb-1">
              <BrandLogo
                logoUrl={barberConfig?.logo_url}
                businessName={brandName}
                size="lg"
              />
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white">
              Panel del Barbero
            </h1>
            <p className="text-xs text-neutral-400 max-w-xs mx-auto">
              Ingresa con tu <span className="text-amber-400 font-semibold">Correo</span>,{' '}
              <span className="text-amber-400 font-semibold">Usuario</span> o{' '}
              <span className="text-amber-400 font-semibold">Cédula</span>
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5 animate-shake">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Identifier Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-amber-400" />
                Identificador (Correo, Usuario o Cédula)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Ej: barbero, 123456789 o admin@barberruta.com"
                  autoComplete="username"
                  required
                  className="w-full px-4 py-3 bg-neutral-950 border border-neutral-800 rounded-xl text-sm text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition font-sans"
                />
              </div>
            </div>

            {/* Password Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                Contraseña
              </label>

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  required
                  className="w-full pl-4 pr-11 py-3 bg-neutral-950 border border-neutral-800 rounded-xl text-sm text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-neutral-500 hover:text-neutral-300 transition"
                  tabIndex={-1}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 font-extrabold text-neutral-950 text-sm flex items-center justify-center gap-2 transition shadow-xl shadow-amber-500/20 disabled:opacity-50 disabled:pointer-events-none mt-2"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
                  <span>Verificando Credenciales...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Iniciar Sesión en el Panel</span>
                </>
              )}
            </button>
          </form>
        </div>
      </main>

      {/* Footer */}
      <footer className="text-center text-[11px] text-neutral-600">
        {brandName} Admin Auth &copy; 2026 — Acceso seguro para profesionales.
      </footer>
    </div>
  );
}
