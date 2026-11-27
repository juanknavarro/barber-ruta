'use client';

import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Scissors,
  Phone,
  MapPin,
  Calendar,
  Clock,
  Sparkles,
  CheckCircle2,
  Navigation,
  MessageSquare,
  ArrowRight,
  AlertCircle,
  User,
  Info,
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { Service, BarberConfig, ServiceMode } from '@/types/database';
import { findClientByPhone, createAppointment, normalizePhone } from '@/services/booking';
import { getAvailableSlots, AvailableSlot } from '@/services/availability';
import { getBarberConfig } from '@/services/settings';
import { resolveBarberTenant } from '@/services/tenant';
import { formatCOP, formatTravelTime } from '@/lib/utils';
import DynamicLocationPicker from '@/components/maps/DynamicLocationPicker';
import BrandLogo from '@/components/BrandLogo';
import { APP_NAME } from '@/lib/brand';

// Default services fallback in case Supabase is empty or connection is offline
const FALLBACK_SERVICES: Service[] = [
  {
    id: 's-1',
    name: 'Corte Clásico & Fade Urbano',
    description: 'Corte moderno con degradado a navaja o máquina, lavado express y peinado.',
    duration_minutes: 45,
    price: 28000,
    active: true,
    created_at: '2026-10-30T00:00:00.000Z',
  },
  {
    id: 's-2',
    name: 'Barba Spa & Toalla Caliente',
    description: 'Perfilado con navaja higiénica, tratamiento de aceites y toalla caliente.',
    duration_minutes: 30,
    price: 20000,
    active: true,
    created_at: '2026-10-30T00:00:00.000Z',
  },
  {
    id: 's-3',
    name: 'Combo VIP: Corte + Barba + Mascarilla',
    description: 'Fade pulido, diseño de barba, mascarilla negra exfoliante y toalla tibia.',
    duration_minutes: 60,
    price: 45000,
    active: true,
    created_at: '2026-10-30T00:00:00.000Z',
  },
  {
    id: 's-4',
    name: 'Corte Infantil / Joven',
    description: 'Corte paciente y con estilo para niños y adolescentes en casa.',
    duration_minutes: 35,
    price: 22000,
    active: true,
    created_at: '2026-10-30T00:00:00.000Z',
  },
];

interface QuickDate {
  dateStr: string;
  dayName: string;
  dayNumber: string;
  monthName: string;
  isToday: boolean;
  isTomorrow: boolean;
}

function generateNext14Days(baseDateStr: string): QuickDate[] {
  if (!baseDateStr) return [];
  const [year, month, day] = baseDateStr.split('-').map(Number);
  const baseDate = new Date(year, month - 1, day);
  const list: QuickDate[] = [];

  for (let i = 0; i < 14; i++) {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() + i);

    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dayNum = String(d.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${dayNum}`;

    const rawDay = d.toLocaleDateString('es-CO', { weekday: 'short' });
    const dayName = rawDay.charAt(0).toUpperCase() + rawDay.slice(1).replace('.', '');

    const rawMonth = d.toLocaleDateString('es-CO', { month: 'short' });
    const monthName = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1).replace('.', '');

    list.push({
      dateStr,
      dayName,
      dayNumber: String(d.getDate()),
      monthName,
      isToday: i === 0,
      isTomorrow: i === 1,
    });
  }

  return list;
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const dayName = date.toLocaleDateString('es-CO', { weekday: 'short' });
  const monthName = date.toLocaleDateString('es-CO', { month: 'short' });
  const dayCapitalized = dayName.charAt(0).toUpperCase() + dayName.slice(1).replace('.', '');
  const monthCapitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1).replace('.', '');
  return `${dayCapitalized} ${d} ${monthCapitalized}`;
}

function AgendarCitaContent() {
  const searchParams = useSearchParams();
  const slugParam = searchParams.get('b');
  const [barberId, setBarberId] = useState<string | null>(null);
  const [isTenantReady, setIsTenantReady] = useState(false);

  // Form state
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [addressText, setAddressText] = useState('');
  const [addressReference, setAddressReference] = useState('');
  const [lat, setLat] = useState<number>(8.7509); // Montería default
  const [lng, setLng] = useState<number>(-75.8814);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  
  // Today formatted as YYYY-MM-DD (initialized in useEffect to preserve build prerender purity)
  const [todayStr, setTodayStr] = useState('2026-10-30');
  const [appointmentDate, setAppointmentDate] = useState('2026-10-30');
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [notes, setNotes] = useState('');

  // Date picker ref & quick days list
  const dateInputRef = useRef<HTMLInputElement>(null);
  const quickDates = useMemo(() => generateNext14Days(todayStr), [todayStr]);

  const handleOpenCalendar = () => {
    if (dateInputRef.current) {
      try {
        if ('showPicker' in HTMLInputElement.prototype) {
          dateInputRef.current.showPicker();
        } else {
          dateInputRef.current.focus();
        }
      } catch {
        dateInputRef.current.focus();
      }
    }
  };

  // UI / Logic states
  const [barberConfig, setBarberConfig] = useState<BarberConfig | null>(null);
  const [serviceMode, setServiceMode] = useState<ServiceMode>('domicilio');
  const [services, setServices] = useState<Service[]>(FALLBACK_SERVICES);
  const [isSearchingClient, setIsSearchingClient] = useState(false);
  const [isReturningClient, setIsReturningClient] = useState(false);
  const [clientVisits, setClientVisits] = useState(0);

  // Initialize today's date on mount
  useEffect(() => {
    const currentToday = new Date().toISOString().split('T')[0];
    setTodayStr(currentToday);
    setAppointmentDate(currentToday);
  }, []);

  const [availableSlots, setAvailableSlots] = useState<AvailableSlot[]>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Success view state
  const [confirmedBooking, setConfirmedBooking] = useState<{
    trackingToken: string;
    clientName: string;
    serviceName: string;
    date: string;
    time: string;
    price: number;
    address: string;
    serviceMode: ServiceMode;
  } | null>(null);

  // 1. Resolve tenant by ?b=<slug> (or primary barber), then fetch barber config and services
  useEffect(() => {
    let isCancelled = false;
    async function loadInitialData() {
      let resolvedBarberId: string | null = null;
      try {
        const tenant = await resolveBarberTenant(slugParam);
        resolvedBarberId = tenant.barberId;
        if (!isCancelled) {
          setBarberId(resolvedBarberId);
        }
      } catch (err) {
        console.warn('Error resolving tenant:', err);
      }

      try {
        const cfg = await getBarberConfig(resolvedBarberId);
        if (!isCancelled) {
          setBarberConfig(cfg);
          setServiceMode(cfg.operation_mode === 'local' ? 'local' : 'domicilio');
        }
      } catch (err) {
        console.warn('Using fallback config:', err);
      }

      try {
        let srvQuery = supabase
          .from('services')
          .select('*')
          .eq('active', true)
          .order('price', { ascending: true });
        if (resolvedBarberId) {
          srvQuery = srvQuery.eq('barber_id', resolvedBarberId);
        }
        const { data, error } = await srvQuery;

        if (!isCancelled) {
          if (!error && data && data.length > 0) {
            setServices(data as Service[]);
            setSelectedService(data[0] as Service);
          } else {
            setSelectedService(FALLBACK_SERVICES[0]);
          }
          setIsTenantReady(true);
        }
      } catch (err) {
        console.warn('Using fallback services:', err);
        if (!isCancelled) {
          setSelectedService(FALLBACK_SERVICES[0]);
          setIsTenantReady(true);
        }
      }
    }
    loadInitialData();
    return () => {
      isCancelled = true;
    };
  }, [slugParam]);

  // 2. Auto-recognition by phone when 10 digits are reached
  useEffect(() => {
    if (!isTenantReady) return;
    const clean = normalizePhone(phone);
    if (clean.length === 10) {
      setIsSearchingClient(true);
      findClientByPhone(clean, barberId)
        .then((client) => {
          setIsSearchingClient(false);
          if (client) {
            setIsReturningClient(true);
            setFullName(client.full_name);
            setAddressText(client.address_text);
            if (client.address_reference) setAddressReference(client.address_reference);
            if (client.lat && client.lng) {
              setLat(client.lat);
              setLng(client.lng);
            }
            setClientVisits(client.total_visits);
          } else {
            setIsReturningClient(false);
          }
        })
        .catch(() => setIsSearchingClient(false));
    } else {
      setIsReturningClient(false);
    }
  }, [phone, barberId, isTenantReady]);

  const effectiveLat = serviceMode === 'local' && barberConfig ? barberConfig.base_lat : lat;
  const effectiveLng = serviceMode === 'local' && barberConfig ? barberConfig.base_lng : lng;

  // 3. Re-calculate available slots whenever date, service duration, mode, or location change
  useEffect(() => {
    if (!isTenantReady || !selectedService || !appointmentDate || !effectiveLat || !effectiveLng) return;

    let isCancelled = false;
    setIsLoadingSlots(true);
    setSelectedSlot(null);

    getAvailableSlots(appointmentDate, selectedService.duration_minutes, effectiveLat, effectiveLng, barberId)
      .then((slots) => {
        if (!isCancelled) {
          setAvailableSlots(slots);
          setIsLoadingSlots(false);
          if (slots.length > 0) {
            setSelectedSlot(slots[0]);
          }
        }
      })
      .catch((err) => {
        console.error('Error fetching slots:', err);
        if (!isCancelled) {
          setAvailableSlots([]);
          setIsLoadingSlots(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [appointmentDate, selectedService?.id, selectedService?.duration_minutes, effectiveLat, effectiveLng, serviceMode, barberId, isTenantReady]);

  // Handle Location Picker Changes
  const handleLocationChange = (newLat: number, newLng: number) => {
    setLat(newLat);
    setLng(newLng);
  };

  // Submit appointment
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);

    if (!phone || normalizePhone(phone).length < 10) {
      setBookingError('Por favor ingresa un número de celular válido de 10 dígitos.');
      return;
    }
    if (!fullName.trim()) {
      setBookingError('Por favor ingresa tu nombre completo.');
      return;
    }
    if (serviceMode === 'domicilio' && !addressText.trim()) {
      setBookingError('Por favor indica tu dirección de domicilio.');
      return;
    }
    if (!selectedService) {
      setBookingError('Por favor selecciona un servicio.');
      return;
    }
    if (!selectedSlot) {
      setBookingError('Por favor selecciona un horario disponible.');
      return;
    }

    setIsSubmitting(true);
    const resolvedAddress =
      serviceMode === 'local'
        ? barberConfig?.base_address || 'En el local'
        : addressText;

    try {
      const result = await createAppointment({
        phone,
        fullName,
        addressText: resolvedAddress,
        addressReference: serviceMode === 'local' ? 'Cita en el local' : addressReference,
        lat: effectiveLat,
        lng: effectiveLng,
        serviceId: selectedService.id,
        appointmentDate,
        startTime: selectedSlot.time,
        serviceDuration: selectedService.duration_minutes,
        price: selectedService.price,
        serviceMode,
        barberId,
        notes,
      });

      setIsSubmitting(false);

      if (result.success && result.trackingToken) {
        setConfirmedBooking({
          trackingToken: result.trackingToken,
          clientName: fullName,
          serviceName: selectedService.name,
          date: appointmentDate,
          time: selectedSlot.time,
          price: selectedService.price,
          address: resolvedAddress,
          serviceMode,
        });
      } else {
        setBookingError(result.error || 'No se pudo agendar la cita. Inténtalo de nuevo.');
      }
    } catch (err: any) {
      setIsSubmitting(false);
      setBookingError(err.message || 'Error de conexión al procesar la reserva.');
    }
  };

  // =========================================================================
  // SUCCESS SCREEN
  // =========================================================================
  if (confirmedBooking) {
    const trackingUrl = typeof window !== 'undefined'
      ? `${window.location.origin}/track/${confirmedBooking.trackingToken}`
      : `/track/${confirmedBooking.trackingToken}`;

    const businessName = barberConfig?.business_name || 'BarberRuta';
    const rawBarberPhone = (barberConfig?.phone || '573001234567').replace(/\D/g, '');
    const barberWaPhone = rawBarberPhone.startsWith('57') ? rawBarberPhone : `57${rawBarberPhone}`;

    const whatsappMessage = encodeURIComponent(
      `¡Hola! Acabo de agendar una cita ${confirmedBooking.serviceMode === 'local' ? 'en el local' : 'a domicilio'} con ${businessName} 💈\n\n` +
      `👤 Cliente: ${confirmedBooking.clientName}\n` +
      `✂️ Servicio: ${confirmedBooking.serviceName}\n` +
      `📅 Fecha: ${confirmedBooking.date} a las ${confirmedBooking.time}\n` +
      `📍 ${confirmedBooking.serviceMode === 'local' ? 'Lugar (Local)' : 'Dirección'}: ${confirmedBooking.address}\n` +
      `💰 Total: ${formatCOP(confirmedBooking.price)}\n\n` +
      `🔗 Seguimiento de cita:\n${trackingUrl}`
    );

    const whatsappUrl = `https://wa.me/${barberWaPhone}?text=${whatsappMessage}`;

    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-100 py-12 px-4 sm:px-6 flex items-center justify-center">
        <div className="max-w-md w-full bg-neutral-900/90 border border-neutral-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl backdrop-blur text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="space-y-1">
            <span className="text-xs font-semibold tracking-wider uppercase text-amber-400">
              ¡Cita Confirmada con Éxito!
            </span>
            <h1 className="text-2xl font-black text-white">
              {confirmedBooking.serviceMode === 'local'
                ? '¡Tu turno en la barbería está agendado!'
                : 'Tu Barbero ya tiene la ruta lista'}
            </h1>
            <p className="text-xs text-neutral-400">
              Código de servicio: <span className="font-mono text-amber-400 font-bold">{confirmedBooking.trackingToken}</span>
            </p>
          </div>

          {/* Appointment Summary Box */}
          <div className="bg-neutral-950/80 border border-neutral-800 rounded-2xl p-4 text-left space-y-3 text-xs">
            <div className="flex justify-between items-center border-b border-neutral-800/80 pb-2">
              <span className="text-neutral-400">Cliente</span>
              <span className="font-semibold text-neutral-100">{confirmedBooking.clientName}</span>
            </div>
            <div className="flex justify-between items-center border-b border-neutral-800/80 pb-2">
              <span className="text-neutral-400">Servicio</span>
              <span className="font-semibold text-neutral-100">{confirmedBooking.serviceName}</span>
            </div>
            <div className="flex justify-between items-center border-b border-neutral-800/80 pb-2">
              <span className="text-neutral-400">Horario programado</span>
              <span className="font-semibold text-amber-400">
                {confirmedBooking.date} • {confirmedBooking.time}
              </span>
            </div>
            <div className="flex justify-between items-center border-b border-neutral-800/80 pb-2">
              <span className="text-neutral-400">Dirección</span>
              <span className="font-semibold text-neutral-100 text-right truncate max-w-[200px]">
                {confirmedBooking.address}
              </span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-neutral-400">Total a Pagar (COP)</span>
              <span className="text-sm font-bold text-emerald-400">
                {formatCOP(confirmedBooking.price)}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-3 pt-2">
            <Link
              href={`/track/${confirmedBooking.trackingToken}`}
              className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 font-bold text-neutral-950 text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-amber-500/20"
            >
              <Navigation className="w-4 h-4" />
              Ver seguimiento de mi cita en vivo
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-600/20"
            >
              <MessageSquare className="w-4 h-4" />
              Confirmar por WhatsApp al Barbero
            </a>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Link
                href="/"
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
              >
                ← Volver al Inicio
              </Link>
              <button
                type="button"
                onClick={() => setConfirmedBooking(null)}
                className="py-2.5 px-3 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 text-neutral-300 hover:text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                Agendar otra cita
              </button>
            </div>
          </div>

          <p className="text-[11px] text-neutral-500">
            {confirmedBooking.serviceMode === 'local'
              ? 'Guarda este enlace o revisa tu WhatsApp para consultar el estado de tu turno en la barbería.'
              : 'Guarda este enlace o revisa tu WhatsApp para seguir la moto del barbero en tiempo real.'}
          </p>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MAIN BOOKING FORM
  // =========================================================================
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 py-8 px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex justify-center mb-1 hover:scale-105 transition">
            <BrandLogo
              logoUrl={barberConfig?.logo_url}
              businessName={barberConfig?.business_name || APP_NAME}
              size="xl"
            />
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            {serviceMode === 'local'
              ? `Agenda en ${barberConfig?.business_name || APP_NAME}`
              : barberConfig?.operation_mode === 'hibrido'
              ? `Agenda tu Cita — ${barberConfig?.business_name || APP_NAME}`
              : 'Agenda tu Barbero a Domicilio'}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-400">
            {serviceMode === 'local'
              ? 'Agenda tu turno presencial sin filas ni contratiempos.'
              : 'Sin contraseñas. Reconocimiento rápido por tu WhatsApp y cálculo inteligente de viaje en moto.'}
          </p>
        </div>

        <form onSubmit={handleBookingSubmit} className="space-y-6">
          {/* SELECTOR DE MODALIDAD EN MODO HÍBRIDO */}
          {barberConfig?.operation_mode === 'hibrido' && (
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-3 shadow-xl backdrop-blur">
              <label className="text-sm font-bold text-white block">
                ¿Dónde deseas tu servicio?
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setServiceMode('local')}
                  className={`p-3.5 rounded-2xl border text-left transition flex flex-col gap-1 cursor-pointer ${
                    serviceMode === 'local'
                      ? 'border-amber-500 bg-amber-500/15 shadow-lg shadow-amber-500/10'
                      : 'border-neutral-800 bg-neutral-950/70 hover:border-neutral-700'
                  }`}
                >
                  <span className="text-lg">💈</span>
                  <span className={`text-xs sm:text-sm font-bold ${serviceMode === 'local' ? 'text-amber-400' : 'text-white'}`}>
                    En el Local
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    Te atendemos en nuestra sede
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setServiceMode('domicilio')}
                  className={`p-3.5 rounded-2xl border text-left transition flex flex-col gap-1 cursor-pointer ${
                    serviceMode === 'domicilio'
                      ? 'border-blue-500 bg-blue-500/15 shadow-lg shadow-blue-500/10'
                      : 'border-neutral-800 bg-neutral-950/70 hover:border-neutral-700'
                  }`}
                >
                  <span className="text-lg">🛵</span>
                  <span className={`text-xs sm:text-sm font-bold ${serviceMode === 'domicilio' ? 'text-blue-400' : 'text-white'}`}>
                    A Domicilio
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    Vamos en moto hasta tu casa
                  </span>
                </button>
              </div>
            </div>
          )}
          {/* STEP 1: SMART PHONE & RECOGNITION */}
          <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl backdrop-blur">
            <div className="flex items-center justify-between border-b border-neutral-800/80 pb-3">
              <label className="text-sm font-bold text-white flex items-center gap-2">
                <Phone className="w-4 h-4 text-amber-400" />
                1. Tu Número de Celular / WhatsApp
              </label>
              {isSearchingClient && (
                <span className="text-[11px] text-neutral-400 flex items-center gap-1">
                  <Navigation className="w-3 h-3 text-amber-400 animate-spin" />
                  Buscando historial...
                </span>
              )}
            </div>

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500 text-sm font-semibold">
                +57
              </div>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="300 123 4567"
                maxLength={14}
                required
                className="w-full pl-13 pr-4 py-3 bg-neutral-950 border border-neutral-800 rounded-xl text-neutral-100 placeholder-neutral-600 font-mono text-sm focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition"
              />
            </div>

            {/* Returning Client Recognition Badge */}
            {isReturningClient && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-start gap-2.5 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold">¡Hola de nuevo, {fullName}!</span>
                  <p className="text-emerald-300/80 text-[11px] mt-0.5">
                    Hemos cargado tu dirección habitual ({clientVisits} servicios completados). Puedes actualizarla si te encuentras en otro lugar.
                  </p>
                </div>
              </div>
            )}

            {/* Client Name Input */}
            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-medium text-neutral-300 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-neutral-400" />
                Nombre Completo
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. Juan Pérez"
                required
                className="w-full px-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-sm text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-amber-500 transition"
              />
            </div>

            {/* Address & Map Picker (only in domicilio mode) or Local Shop Info */}
            {serviceMode === 'local' ? (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
                <MapPin className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-xs font-bold text-amber-400 block">
                    💈 Atención Presencial en el Local
                  </span>
                  <p className="text-xs text-neutral-200 font-medium mt-0.5">
                    {barberConfig?.base_address || 'Sede Principal'}
                  </p>
                  <p className="text-[11px] text-neutral-400 mt-1">
                    No necesitas ingresar tu dirección ni ubicar pin en el mapa.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Address Text and Reference */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-300 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-neutral-400" />
                      Dirección Escrita
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={addressText}
                        onChange={(e) => setAddressText(e.target.value)}
                        placeholder="Calle 12 # 34-56"
                        required
                        className="w-full pl-4 pr-10 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-sm text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-amber-500 transition"
                      />
                      <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-amber-400/70" title="Sincronizada con el mapa">
                        <MapPin className="w-4 h-4" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-300 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-neutral-400" />
                      Referencia de llegada
                    </label>
                    <input
                      type="text"
                      value={addressReference}
                      onChange={(e) => setAddressReference(e.target.value)}
                      placeholder="Apto 302, reja blanca"
                      className="w-full px-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-sm text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-amber-500 transition"
                    />
                  </div>
                </div>

                {/* Interactive Map Picker */}
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-neutral-300 flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5 text-amber-400" />
                      Confirma el Pin de tu Casa en el Mapa
                    </span>
                    <span className="text-[11px] text-neutral-500">
                      Para calcular los minutos exactos de moto
                    </span>
                  </div>
                  <DynamicLocationPicker
                    initialLat={lat}
                    initialLng={lng}
                    onChange={handleLocationChange}
                    currentAddress={addressText}
                    onAddressResolved={(addr) => setAddressText(addr)}
                    className="h-64 sm:h-72"
                  />
                </div>
              </>
            )}
          </div>

          {/* STEP 2: SERVICE & DATE */}
          <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl backdrop-blur">
            <label className="text-sm font-bold text-white flex items-center gap-2 border-b border-neutral-800/80 pb-3">
              <Scissors className="w-4 h-4 text-amber-400" />
              2. Elige tu Servicio y Fecha
            </label>

            {/* Services Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {services.map((service) => {
                const isSelected = selectedService?.id === service.id;
                return (
                  <div
                    key={service.id}
                    onClick={() => setSelectedService(service)}
                    className={`p-4 rounded-2xl border cursor-pointer transition flex flex-col justify-between ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10 shadow-lg shadow-amber-500/5'
                        : 'border-neutral-800 bg-neutral-950/70 hover:border-neutral-700'
                    }`}
                  >
                    <div>
                      <div className="flex justify-between items-start gap-2">
                        <span className={`text-sm font-bold ${isSelected ? 'text-amber-400' : 'text-white'}`}>
                          {service.name}
                        </span>
                        {isSelected && <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />}
                      </div>
                      {service.description && (
                        <p className="text-[11px] text-neutral-400 mt-1 line-clamp-2">
                          {service.description}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-between items-center pt-3 mt-2 border-t border-neutral-800/60 text-xs">
                      <span className="text-neutral-400 flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3 text-neutral-500" />
                        {service.duration_minutes} min
                      </span>
                      <span className="font-bold text-emerald-400">
                        {formatCOP(service.price)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* SELECTOR DE FECHA VISUAL E INTERACTIVO EN DOS NIVELES */}
            <div className="space-y-3 pt-3 border-t border-neutral-800/80">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  Fecha del Servicio
                </label>
                <span className="text-[11px] text-neutral-400">
                  Próximos 14 días
                </span>
              </div>

              {/* Nivel 1: Carrusel Rápido Horizontal */}
              <div className="flex gap-2 overflow-x-auto pb-2 pt-0.5 scrollbar-thin scrollbar-thumb-neutral-800 scrollbar-track-transparent snap-x -mx-1 px-1">
                {quickDates.map((item) => {
                  const isSelected = appointmentDate === item.dateStr;
                  return (
                    <button
                      key={item.dateStr}
                      type="button"
                      onClick={() => setAppointmentDate(item.dateStr)}
                      className={`shrink-0 w-[68px] sm:w-[72px] py-2.5 px-1.5 rounded-2xl border transition-all flex flex-col items-center justify-between text-center snap-start ${
                        isSelected
                          ? 'bg-amber-500 border-amber-500 text-neutral-950 font-bold shadow-lg shadow-amber-500/25 scale-[1.03]'
                          : 'bg-neutral-950/80 border-neutral-800 text-neutral-300 hover:border-neutral-700 hover:bg-neutral-900'
                      }`}
                    >
                      {/* Día / Hoy / Mañana */}
                      <span
                        className={`text-[10px] uppercase tracking-wider font-semibold ${
                          isSelected
                            ? 'text-neutral-950'
                            : item.isToday
                            ? 'text-amber-400 font-bold'
                            : item.isTomorrow
                            ? 'text-blue-400'
                            : 'text-neutral-500'
                        }`}
                      >
                        {item.isToday ? 'Hoy' : item.isTomorrow ? 'Mañana' : item.dayName}
                      </span>

                      {/* Número de día grande */}
                      <span className="text-xl sm:text-2xl font-extrabold my-0.5 tracking-tight leading-none">
                        {item.dayNumber}
                      </span>

                      {/* Mes */}
                      <span
                        className={`text-[11px] ${
                          isSelected ? 'text-neutral-950/90 font-semibold' : 'text-neutral-400'
                        }`}
                      >
                        {item.monthName}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Nivel 2: Botón para desplegar calendario con showPicker() */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleOpenCalendar}
                  className="py-2.5 px-4 rounded-xl border border-neutral-800 bg-neutral-950 hover:bg-neutral-900 hover:border-amber-500/50 text-xs font-semibold text-neutral-200 transition flex items-center justify-center gap-2 group shadow-sm"
                >
                  <Calendar className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
                  <span>Elegir otra fecha en calendario</span>
                </button>

                <div className="px-3.5 py-2 rounded-xl bg-neutral-950/90 border border-neutral-800 text-xs text-neutral-300 flex items-center justify-between sm:justify-end gap-2">
                  <span className="text-neutral-500 text-[11px]">Día seleccionado:</span>
                  <span className="font-bold text-amber-400">
                    {formatDisplayDate(appointmentDate)}
                  </span>
                </div>

                {/* Input nativo date para ejecutar .showPicker() */}
                <input
                  ref={dateInputRef}
                  type="date"
                  min={todayStr}
                  value={appointmentDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setAppointmentDate(e.target.value);
                    }
                  }}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only"
                />
              </div>
            </div>
          </div>

          {/* STEP 3: AVAILABLE SLOTS WITH OSRM MOTORCYCLE TIME */}
          <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl backdrop-blur">
            <div className="flex items-center justify-between border-b border-neutral-800/80 pb-3">
              <label className="text-sm font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                3. Horarios Disponibles
              </label>
              <span className="text-[11px] text-neutral-400 flex items-center gap-1">
                <Navigation className="w-3 h-3 text-blue-400" />
                {serviceMode === 'local' ? 'Turnos del local' : 'Calculado con OSRM'}
              </span>
            </div>

            {isLoadingSlots ? (
              <div className="py-8 text-center space-y-2">
                <Navigation className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
                <p className="text-xs text-neutral-400">
                  {serviceMode === 'local'
                    ? 'Consultando turnos disponibles en el local...'
                    : 'Calculando tiempos reales de viaje en moto y holgura...'}
                </p>
              </div>
            ) : availableSlots.length === 0 ? (
              <div className="py-6 text-center text-xs text-neutral-500 bg-neutral-950/60 rounded-2xl border border-neutral-800 p-4">
                No hay horarios disponibles para esta fecha. Intenta con otra fecha.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {availableSlots.map((slot) => {
                  const isSelected = selectedSlot?.time === slot.time;
                  return (
                    <button
                      type="button"
                      key={slot.time}
                      onClick={() => setSelectedSlot(slot)}
                      className={`py-3 px-3 rounded-xl border text-center transition flex flex-col items-center justify-center gap-0.5 ${
                        isSelected
                          ? 'border-amber-500 bg-amber-500 text-neutral-950 font-bold shadow-md shadow-amber-500/20'
                          : 'border-neutral-800 bg-neutral-950/90 hover:border-neutral-700 text-neutral-200'
                      }`}
                    >
                      <span className="text-sm font-semibold">{slot.time}</span>
                      <span
                        className={`text-[10px] ${
                          isSelected ? 'text-neutral-900/90' : 'text-neutral-400'
                        }`}
                      >
                        {serviceMode === 'local'
                          ? '💈 En el local'
                          : `🛵 ~${formatTravelTime(slot.travelTimeMinutes)} viaje`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Optional Notes */}
            <div className="space-y-1.5 pt-2">
              <label className="text-xs font-medium text-neutral-400">
                Instrucciones adicionales para el barbero (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Tocar el timbre con fuerza, perro amigable en casa..."
                className="w-full px-4 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-amber-500 transition"
              />
            </div>
          </div>

          {/* Error Banner */}
          {bookingError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{bookingError}</span>
            </div>
          )}

          {/* Submit Action */}
          <button
            type="submit"
            disabled={isSubmitting || !selectedSlot}
            className="w-full py-4 px-6 rounded-2xl bg-amber-500 hover:bg-amber-400 font-extrabold text-neutral-950 text-base transition flex items-center justify-center gap-2 shadow-xl shadow-amber-500/20 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isSubmitting ? (
              <>
                <Navigation className="w-5 h-5 animate-spin" />
                Registrando Reserva...
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5" />
                {serviceMode === 'local'
                  ? `Confirmar Reserva en el Local ${selectedService ? `(${formatCOP(selectedService.price)})` : ''}`
                  : `Confirmar Reserva a Domicilio ${selectedService ? `(${formatCOP(selectedService.price)})` : ''}`}
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AgendarCitaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-amber-500/20 border-t-amber-500 rounded-full animate-spin" />
        </div>
      }
    >
      <AgendarCitaContent />
    </Suspense>
  );
}
