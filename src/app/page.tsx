'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Navigation, Calendar, ShieldCheck, ArrowRight, Clock } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { APP_NAME, IS_DEDICATED_LICENSE } from '@/lib/brand';
import { getBarberConfig } from '@/services/settings';
import { resolveBarberTenant } from '@/services/tenant';
import { BarberConfig } from '@/types/database';

function HomeContent() {
  const searchParams = useSearchParams();
  const slugParam = searchParams.get('b');
  const [config, setConfig] = useState<BarberConfig | null>(null);

  useEffect(() => {
    resolveBarberTenant(slugParam)
      .then((t) => getBarberConfig(t.barberId))
      .then(setConfig)
      .catch(() => {});
  }, [slugParam]);

  const brandName = config?.business_name?.trim() || APP_NAME;
  const opMode = config?.operation_mode || 'domicilio';
  const agendarHref = slugParam ? `/agendar?b=${encodeURIComponent(slugParam)}` : '/agendar';

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col justify-between selection:bg-amber-500 selection:text-neutral-950">
      {/* Top Navbar */}
      <header className="border-b border-neutral-800 bg-neutral-900/50 backdrop-blur sticky top-0 z-30 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo logoUrl={config?.logo_url} businessName={brandName} size="md" />
            <div>
              <span className="font-extrabold text-lg tracking-tight text-white">{brandName}</span>
              <span className="block text-[10px] text-amber-400 font-medium tracking-wide uppercase">
                {opMode === 'local'
                  ? 'Reservas en Barbería'
                  : opMode === 'hibrido'
                  ? 'Barbería en Local y a Domicilio'
                  : 'Barberos a Domicilio'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-300 hover:text-white bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition"
            >
              Panel Barbero
            </Link>
            <Link
              href={agendarHref}
              className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-950 bg-amber-500 hover:bg-amber-400 transition shadow-md shadow-amber-500/20"
            >
              Agendar Cita
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="max-w-5xl mx-auto px-6 py-16 sm:py-24 text-center space-y-8">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold">
          <Navigation className="w-3.5 h-3.5" />
          {opMode === 'local'
            ? 'Turnos presenciales sin filas'
            : 'Tiempos reales con OSRM & OpenStreetMap'}
        </div>

        <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white max-w-3xl mx-auto leading-tight">
          {opMode === 'local' ? 'Tu Barbería VIP,' : 'Tu Barbero VIP a Domicilio,'} <br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-amber-200 to-amber-500">
            {opMode === 'local' ? 'Turnos Sin Filas' : 'con Rutas Inteligentes'}
          </span>
        </h1>

        <p className="text-base sm:text-lg text-neutral-400 max-w-2xl mx-auto">
          {opMode === 'local'
            ? 'Agenda tu turno presencial en segundos sin contraseñas y recibe confirmación directa en tu WhatsApp.'
            : 'Gestiona citas considerando los tiempos de traslado en moto, permite a tus clientes agendar sin contraseñas y ofréceles seguimiento en tiempo real.'}
        </p>

        {/* CTA Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
          <Link
            href={agendarHref}
            className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-base flex items-center justify-center gap-2 transition shadow-xl shadow-amber-500/20"
          >
            <Calendar className="w-5 h-5" />
            Agendar Servicio
            <ArrowRight className="w-4 h-4 ml-1" />
          </Link>
          <Link
            href="/dashboard"
            className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-800 hover:border-neutral-700 font-semibold text-base flex items-center justify-center gap-2 transition"
          >
            Ver Dashboard Barbero
          </Link>
        </div>

        {/* Feature Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-16 text-left">
          <div className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-white text-base">
              {opMode === 'local' ? 'Agenda Sin Esperas' : 'Traslados en Moto Reales'}
            </h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              {opMode === 'local'
                ? 'Horarios optimizados en tiempo real para que llegues directo a la silla sin hacer fila.'
                : 'Cálculo de trayectos con OSRM para evitar retrasos y respetar los tiempos entre cada cliente.'}
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
              <Navigation className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-white text-base">Tracking en Vivo</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              El cliente sigue el estado de su cita en vivo con Supabase Realtime y sabe exactamente cuándo es su turno.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-white text-base">Control de No-Shows</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Reconocimiento por teléfono, métricas de inasistencias y notificaciones automáticas por WhatsApp.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-neutral-900 py-6 text-center text-xs text-neutral-600">
        {brandName} &copy; 2026 — {IS_DEDICATED_LICENSE ? 'Sistema de Reservas y Gestión.' : 'Plataforma SaaS PWA para Barberías.'}
      </footer>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-amber-500/20 border-t-amber-500 rounded-full animate-spin" />
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
