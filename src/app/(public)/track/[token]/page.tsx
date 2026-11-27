'use client';

import React, { useEffect, useState, use, Suspense } from 'react';
import Link from 'next/link';
import {
  Clock,
  MapPin,
  MessageSquare,
  CheckCircle,
  Navigation,
  Scissors,
  Phone,
  User,
  Sparkles,
  AlertCircle,
  Home,
  CheckCircle2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { AppointmentStatus, BarberConfig, ServiceMode } from '@/types/database';
import { formatCOP, formatTravelTime } from '@/lib/utils';
import DynamicRouteTrackerMap from '@/components/maps/DynamicRouteTrackerMap';
import BrandLogo from '@/components/BrandLogo';
import { APP_NAME } from '@/lib/brand';

interface TrackingData {
  id: string;
  barber_id?: string | null;
  tracking_token: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  travel_time_minutes: number;
  service_mode?: ServiceMode;
  price: number;
  status: AppointmentStatus;
  barber_current_lat: number | null;
  barber_current_lng: number | null;
  notes: string | null;
  client: {
    id: string;
    full_name: string;
    phone: string;
    address_text: string;
    address_reference: string | null;
    lat: number;
    lng: number;
  };
  service: {
    id: string;
    name: string;
    duration_minutes: number;
    price: number;
  };
}

const DEFAULT_BARBER_CONFIG: BarberConfig = {
  id: 'default',
  business_name: APP_NAME,
  barber_name: 'Carlos "El Mago" Mendoza',
  phone: '+573001234567',
  base_address: 'Centro, Montería',
  base_lat: 8.7509,
  base_lng: -75.8814,
  work_start_time: '08:00:00',
  work_end_time: '19:00:00',
  buffer_minutes: 15,
  created_at: '2026-10-30T00:00:00.000Z',
  updated_at: '2026-10-30T00:00:00.000Z',
};

const STEP_ORDER: AppointmentStatus[] = [
  'confirmada',
  'alistando',
  'en_camino',
  'en_sitio',
  'completada',
];

const STEP_LABELS: Record<string, { title: string; subtitle: string; icon: string }> = {
  confirmada: {
    title: 'Confirmada',
    subtitle: 'Cita agendada',
    icon: '✓',
  },
  alistando: {
    title: 'Alistando',
    subtitle: 'Desinfectando herramientas',
    icon: '🧰',
  },
  en_camino: {
    title: 'En Camino',
    subtitle: 'Barbero en moto hacia tu casa',
    icon: '🛵',
  },
  en_sitio: {
    title: 'En el Sitio',
    subtitle: 'El barbero está en tu puerta',
    icon: '📍',
  },
  completada: {
    title: 'Completada',
    subtitle: '¡Servicio realizado!',
    icon: '✂️',
  },
};

function TrackLiveView({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const resolvedParams = use(params);
  const token = resolvedParams.token;

  const [appointment, setAppointment] = useState<TrackingData | null>(null);
  const [barberConfig, setBarberConfig] = useState<BarberConfig>(DEFAULT_BARBER_CONFIG);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 1. Initial Load of Appointment & Barber Config
  useEffect(() => {
    let isCancelled = false;

    async function loadTrackingData() {
      setIsLoading(true);
      setError(null);
      try {
        // 1. Fetch Appointment with Client and Service (includes barber_id)
        const { data: appData, error: appError } = await supabase
          .from('appointments')
          .select(`
            id,
            barber_id,
            tracking_token,
            appointment_date,
            start_time,
            end_time,
            travel_time_minutes,
            service_mode,
            price,
            status,
            barber_current_lat,
            barber_current_lng,
            notes,
            client:client_id (
              id,
              full_name,
              phone,
              address_text,
              address_reference,
              lat,
              lng
            ),
            service:service_id (
              id,
              name,
              duration_minutes,
              price
            )
          `)
          .eq('tracking_token', token)
          .single();

        if (appError || !appData) {
          throw new Error('No encontramos una cita activa con este código de seguimiento.');
        }

        const typedApp = appData as unknown as TrackingData;

        // 2. Fetch Barber Config scoped to appointment.barber_id
        let cfgQuery = supabase.from('barber_config').select('*');
        if (typedApp.barber_id) {
          cfgQuery = cfgQuery.eq('barber_id', typedApp.barber_id);
        }
        const { data: configData } = await cfgQuery.limit(1).maybeSingle();

        if (!isCancelled) {
          if (configData) {
            setBarberConfig(configData as BarberConfig);
          }
          setAppointment(typedApp);
        }
      } catch (err: any) {
        if (!isCancelled) {
          console.error('[TrackAppointmentPage] Error:', err);
          setError(err.message || 'Error cargando datos de seguimiento.');
        }
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    }

    if (token) {
      loadTrackingData();
    }

    return () => {
      isCancelled = true;
    };
  }, [token]);

  // 2. Realtime Subscription to Appointment Updates
  useEffect(() => {
    if (!appointment?.id) return;

    const channel = supabase
      .channel(`tracking-channel-${appointment.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'appointments',
          filter: `id=eq.${appointment.id}`,
        },
        (payload) => {
          const updatedRow = payload.new as any;
          setAppointment((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              status: updatedRow.status ?? prev.status,
              barber_current_lat: updatedRow.barber_current_lat ?? prev.barber_current_lat,
              barber_current_lng: updatedRow.barber_current_lng ?? prev.barber_current_lng,
              travel_time_minutes: updatedRow.travel_time_minutes ?? prev.travel_time_minutes,
            };
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [appointment?.id]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col items-center justify-center p-6">
        <Navigation className="w-10 h-10 text-amber-400 animate-spin mb-4" />
        <h2 className="text-lg font-bold text-white">Buscando estado de tu servicio...</h2>
        <p className="text-xs text-neutral-400 mt-1">Conectando con Supabase Realtime...</p>
      </div>
    );
  }

  if (error || !appointment) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md bg-neutral-900 border border-neutral-800 rounded-3xl p-8 space-y-4">
          <AlertCircle className="w-12 h-12 text-rose-400 mx-auto" />
          <h2 className="text-xl font-bold text-white">Código no encontrado</h2>
          <p className="text-xs text-neutral-400">
            {error || `El código "${token}" no corresponde a ninguna cita registrada.`}
          </p>
          <Link
            href="/agendar"
            className="inline-block px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-sm transition shadow-lg"
          >
            Agendar Nueva Cita
          </Link>
        </div>
      </div>
    );
  }

  const isLocalService = appointment.service_mode === 'local';
  const localStepOrder: AppointmentStatus[] = ['confirmada', 'en_camino', 'completada'];
  const activeStepOrder = isLocalService ? localStepOrder : STEP_ORDER;

  const stepLabels = isLocalService
    ? {
        ...STEP_LABELS,
        confirmada: {
          title: 'Confirmada',
          subtitle: 'Turno agendado en el local',
          icon: '✓',
        },
        en_camino: {
          title: 'Tu Turno / En Silla',
          subtitle: 'Tu barbero te espera en la silla',
          icon: '💈',
        },
        completada: {
          title: 'Completada',
          subtitle: '¡Servicio realizado!',
          icon: '✂️',
        },
      }
    : STEP_LABELS;

  const shopMapsUrl = `https://www.google.com/maps/search/?api=1&query=${barberConfig.base_lat},${barberConfig.base_lng}`;

  // Calculate coordinates for the tracker map
  const barberLat = appointment.barber_current_lat || barberConfig.base_lat;
  const barberLng = appointment.barber_current_lng || barberConfig.base_lng;
  const clientLat = appointment.client?.lat || barberConfig.base_lat;
  const clientLng = appointment.client?.lng || barberConfig.base_lng;

  // Determine active step index (in local mode, map intermediate statuses cleanly to 3 steps)
  const effectiveLocalStatus: AppointmentStatus =
    isLocalService && (appointment.status === 'en_sitio' || appointment.status === 'en_camino')
      ? 'en_camino'
      : isLocalService && appointment.status === 'alistando'
      ? 'confirmada'
      : appointment.status;
  const currentStepIndex = activeStepOrder.indexOf(effectiveLocalStatus);
  const isCanceled = appointment.status === 'cancelada' || appointment.status === 'no_asistio';

  const cleanPhone = (barberConfig.phone || '').replace(/\D/g, '');
  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
    `¡Hola ${barberConfig.barber_name}! Te consulto sobre mi cita con código ${token} (${appointment.service.name}).`
  )}`;

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 py-6 sm:py-10 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Top Navigation Back */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-xs font-semibold text-neutral-300 hover:text-white transition"
          >
            ← Volver al Inicio
          </Link>
        </div>

        {/* Top Header Card */}
        <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-6 shadow-xl backdrop-blur space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-800/80 pb-4 gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <BrandLogo
                logoUrl={barberConfig.logo_url}
                businessName={barberConfig.business_name}
                size="lg"
              />
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {isLocalService ? 'Estado de Tu Turno' : 'Seguimiento en Vivo'}
                </span>
                <h1 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                  {barberConfig.business_name}
                </h1>
                <p className="text-xs text-neutral-400 font-mono mt-0.5">
                  Cita: <span className="text-amber-400 font-bold">{token}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
              Realtime Activo
            </div>
          </div>

          {/* Special Banner if Canceled / No Show */}
          {isCanceled && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <div>
                <span className="font-bold">
                  {appointment.status === 'cancelada' ? 'Servicio Cancelado' : 'Inasistencia Registrada'}
                </span>
                <p className="text-[11px] text-rose-300/80 mt-0.5">
                  Esta cita ha sido cerrada. Si necesitas reprogramar, puedes agendar nuevamente o escribirle a tu barbero.
                </p>
              </div>
            </div>
          )}

          {/* Stepper progress bar */}
          {!isCanceled && (
            <div className="py-2">
              <div className={`grid ${isLocalService ? 'grid-cols-3' : 'grid-cols-5'} gap-1.5 sm:gap-2 text-center`}>
                {activeStepOrder.map((stepKey, idx) => {
                  const stepInfo = stepLabels[stepKey];
                  const isPassed = currentStepIndex > idx;
                  const isCurrent = currentStepIndex === idx;

                  let circleStyle = 'bg-neutral-900 border-neutral-800 text-neutral-600';
                  let textStyle = 'text-neutral-500';

                  if (isPassed) {
                    circleStyle = 'bg-amber-500 text-neutral-950 font-bold border-amber-500 shadow-md shadow-amber-500/20';
                    textStyle = 'text-amber-400 font-semibold';
                  } else if (isCurrent) {
                    circleStyle = 'bg-blue-500 text-white font-bold border-blue-400 shadow-lg shadow-blue-500/30 animate-pulse';
                    textStyle = 'text-blue-400 font-bold';
                  }

                  return (
                    <div key={stepKey} className="flex flex-col items-center gap-1.5">
                      <div
                        className={`w-9 h-9 rounded-2xl border-2 flex items-center justify-center text-xs transition-all ${circleStyle}`}
                      >
                        {isPassed ? '✓' : stepInfo.icon}
                      </div>
                      <span className={`text-[11px] leading-tight ${textStyle}`}>
                        {stepInfo.title}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Status explanation */}
              <div className="mt-4 p-3 rounded-xl bg-neutral-950/70 border border-neutral-800 text-center text-xs">
                <span className="text-neutral-400">Estado actual: </span>
                <span className="font-bold text-amber-400">
                  {stepLabels[effectiveLocalStatus]?.title || appointment.status}
                </span>
                <span className="text-neutral-400"> — {stepLabels[effectiveLocalStatus]?.subtitle}</span>
              </div>
            </div>
          )}
        </div>

        {/* Real Route Map OR Local Barber Shop Card */}
        {isLocalService ? (
          <div className="bg-neutral-900/90 border border-amber-500/30 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5 uppercase tracking-wider">
                <MapPin className="w-4 h-4" />
                Cita Presencial en el Local
              </span>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 font-semibold">
                💈 En Barbería
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-950/80 border border-neutral-800 space-y-1.5">
              <span className="text-[11px] text-neutral-500">Dirección de la Barbería</span>
              <div className="text-sm font-bold text-white">{barberConfig.base_address}</div>
              <p className="text-xs text-neutral-400">
                Te esperamos puntual a la hora programada ({appointment.start_time.slice(0, 5)}).
              </p>
            </div>

            <a
              href={shopMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-amber-500/20"
            >
              <Navigation className="w-4 h-4" />
              Abrir Ubicación del Local en Google Maps
            </a>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-neutral-300 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-blue-400" />
                Recorrido en Moto (OSRM + OpenStreetMap)
              </span>
              <span className="text-[11px] text-neutral-500 font-mono">
                ~{formatTravelTime(appointment.travel_time_minutes)} tiempo estimado
              </span>
            </div>

            <DynamicRouteTrackerMap
              barberLat={barberLat}
              barberLng={barberLng}
              clientLat={clientLat}
              clientLng={clientLng}
              status={appointment.status}
              clientName={appointment.client.full_name}
              className="h-72 sm:h-80"
            />
          </div>
        )}

        {/* Appointment Details Box */}
        <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-6 shadow-xl space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2 border-b border-neutral-800/80 pb-3">
            <Scissors className="w-4 h-4 text-amber-400" />
            Detalles de tu Reserva
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800 space-y-1">
              <span className="text-neutral-500 text-[11px] flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-neutral-400" />
                Cliente
              </span>
              <div className="font-semibold text-white">{appointment.client.full_name}</div>
              <div className="text-neutral-400 font-mono">{appointment.client.phone}</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800 space-y-1">
              <span className="text-neutral-500 text-[11px] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-neutral-400" />
                Horario Programado
              </span>
              <div className="font-bold text-amber-400 text-sm">
                {appointment.start_time.slice(0, 5)} - {appointment.end_time.slice(0, 5)}
              </div>
              <div className="text-neutral-400">{appointment.appointment_date}</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800 space-y-1 sm:col-span-2">
              <span className="text-neutral-500 text-[11px] flex items-center gap-1">
                <Home className="w-3.5 h-3.5 text-neutral-400" />
                {isLocalService ? 'Ubicación del Local' : 'Dirección de Entrega'}
              </span>
              <div className="font-semibold text-white">
                {isLocalService ? barberConfig.base_address : appointment.client.address_text}
              </div>
              {!isLocalService && appointment.client.address_reference && (
                <div className="text-neutral-400 text-[11px]">
                  Ref: {appointment.client.address_reference}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800 flex items-center justify-between sm:col-span-2">
              <div>
                <span className="text-neutral-500 text-[11px]">Servicio seleccionado</span>
                <div className="font-bold text-white text-sm">{appointment.service.name}</div>
                <div className="text-neutral-400 text-[11px]">
                  Duración aproximada: {appointment.service.duration_minutes} min
                </div>
              </div>
              <div className="text-right">
                <span className="text-neutral-500 text-[11px]">Total a Pagar</span>
                <div className="text-lg font-black text-emerald-400">
                  {formatCOP(appointment.price)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Barber WhatsApp Contact Card */}
        <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-2xl">
              💈
            </div>
            <div>
              <div className="text-sm font-bold text-white">{barberConfig.barber_name}</div>
              <div className="text-xs text-neutral-400">
                {isLocalService ? barberConfig.business_name : 'Tu barbero a domicilio'}
              </div>
              <div className="text-[11px] text-amber-400 font-mono">{barberConfig.phone}</div>
            </div>
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-600/20"
          >
            <MessageSquare className="w-4 h-4" />
            Escribir por WhatsApp al Barbero
          </a>
        </div>
      </div>
    </div>
  );
}

function LoadingTrackerFallback() {
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col items-center justify-center p-6">
      <Navigation className="w-10 h-10 text-amber-400 animate-spin mb-4" />
      <h2 className="text-lg font-bold text-white">Buscando estado de tu servicio...</h2>
      <p className="text-xs text-neutral-400 mt-1">Conectando con Supabase Realtime...</p>
    </div>
  );
}

export default function TrackAppointmentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<LoadingTrackerFallback />}>
      <TrackLiveView params={params} />
    </Suspense>
  );
}
