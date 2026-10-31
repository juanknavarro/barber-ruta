import Link from 'next/link';
import { Scissors, Navigation, Calendar, ShieldCheck, ArrowRight, Clock, MapPin, DollarSign } from 'lucide-react';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col justify-between selection:bg-amber-500 selection:text-neutral-950">
      {/* Top Navbar */}
      <header className="border-b border-neutral-800 bg-neutral-900/50 backdrop-blur sticky top-0 z-30 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center font-bold text-xl shadow-lg shadow-amber-500/10">
              ✂️
            </div>
            <div>
              <span className="font-extrabold text-lg tracking-tight text-white">BarberRuta</span>
              <span className="block text-[10px] text-amber-400 font-medium tracking-wide uppercase">PWA Barberos a Domicilio</span>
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
              href="/agendar"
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
          Tiempos reales con OSRM & OpenStreetMap
        </div>

        <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white max-w-3xl mx-auto leading-tight">
          Tu Barbero VIP a Domicilio, <br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-amber-200 to-amber-500">
            con Rutas Inteligentes
          </span>
        </h1>

        <p className="text-base sm:text-lg text-neutral-400 max-w-2xl mx-auto">
          Gestiona citas considerando los tiempos de traslado en moto, permite a tus clientes agendar sin contraseñas y ofréceles seguimiento en tiempo real estilo delivery.
        </p>

        {/* CTA Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
          <Link
            href="/agendar"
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
            <h3 className="font-bold text-white text-base">Traslados en Moto Reales</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Cálculo de trayectos con OSRM para evitar retrasos y respetar los tiempos entre cada cliente.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
              <Navigation className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-white text-base">Tracking en Vivo</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              El cliente sigue el recorrido en vivo con Supabase Realtime y Leaflet, sabiendo cuándo llega su barbero.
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
        BarberRuta &copy; 2026 — Plataforma SaaS PWA para Barberos a Domicilio.
      </footer>
    </div>
  );
}
