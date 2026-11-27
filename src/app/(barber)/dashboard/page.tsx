'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Calendar,
  CalendarDays,
  Clock,
  DollarSign,
  AlertTriangle,
  MapPin,
  Users,
  Navigation,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Wrench,
  Compass,
  BellRing,
  RotateCcw,
  TrendingUp,
  Search,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  LogOut,
  Banknote,
  Smartphone,
  Shuffle,
  Settings,
  Plus,
  Edit2,
  Check,
  Sliders,
  Scissors,
  Trash2,
  CloudRain,
  CalendarClock,
  Ban,
  Send,
  CreditCard,
  Receipt,
  Sun,
  Moon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import {
  AppointmentStatus,
  AppointmentWithDetails,
  PaymentMethod,
  BankEntity,
  TransferItem,
  CustomBankConfig,
  BarberConfig,
  Service,
} from '@/types/database';
import {
  getAppointmentsByDate,
  updateAppointmentStatus,
  completeAppointment,
  completeStopWithFamilyAppointments,
  markNoShowAppointment,
  markWhatsAppNotified,
  getClientsWithStats,
  ClientWithStats,
  getMonthFinancialReport,
  FinancialReport,
  cancelAppointment,
  rescheduleAppointment,
} from '@/services/dashboard';
import {
  getBarberConfig,
  updateBarberConfig,
  DEFAULT_CUSTOM_BANKS,
  getAllServices,
  createService,
  updateService,
  toggleServiceActive,
  deleteService,
  ensureBarberInitialized,
} from '@/services/settings';
import { AdminSession } from '@/services/auth';
import { logoutAdmin } from '@/services/auth';
import { formatCOP, formatTravelTime } from '@/lib/utils';
import DynamicLocationPicker from '@/components/maps/DynamicLocationPicker';
import MonthlyCalendarView from '@/components/dashboard/MonthlyCalendarView';
import WalkInModal from '@/components/dashboard/WalkInModal';
import FamilyServiceModal from '@/components/dashboard/FamilyServiceModal';
import BrandLogo from '@/components/BrandLogo';
import { APP_NAME } from '@/lib/brand';

type DashboardTab = 'ruta' | 'recordatorios' | 'calendario' | 'clientes' | 'finanzas' | 'ajustes';

function getTodayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTomorrowString(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const y = tomorrow.getFullYear();
  const m = String(tomorrow.getMonth() + 1).padStart(2, '0');
  const d = String(tomorrow.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthYearSpanish(yearMonth: string): string {
  try {
    const [y, m] = yearMonth.split('-').map(Number);
    if (!y || !m) return yearMonth;
    const date = new Date(y, m - 1, 1);
    const monthName = date.toLocaleDateString('es-CO', { month: 'long' });
    const capitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1);
    return `${capitalized} ${y}`;
  } catch {
    return yearMonth;
  }
}

export interface PhysicalStop {
  id: string;
  primaryAppointment: AppointmentWithDetails;
  unifiedFamilyAppointments: AppointmentWithDetails[];
  separateFamilyAppointments: AppointmentWithDetails[];
  totalStopPrice: number;
  allFinished: boolean;
  hasActiveUnified: boolean;
}

function groupAppointmentsIntoStops(allApps: AppointmentWithDetails[]): PhysicalStop[] {
  const childMap = new Map<string, { parentId: string; isUnified: boolean }>();

  // Pass 1: Identify all children and their parent IDs
  for (const app of allApps) {
    const notes = app.notes || '';
    const parentIdMatch = notes.match(/\[PARENT_ID:([a-zA-Z0-9_-]+)\]/);
    if (parentIdMatch) {
      const parentId = parentIdMatch[1];
      const isUnified = notes.includes('[UNIFIED_BILL]') || notes.includes('(Cuenta Unificada)');
      childMap.set(app.id, { parentId, isUnified });
    } else if (notes.includes('- Parada con ') || notes.includes('[Familiar:')) {
      // Fallback for earlier records: find parent with same date, address or name match
      const possibleParent = allApps.find(
        (p) =>
          p.id !== app.id &&
          p.appointment_date === app.appointment_date &&
          !p.notes?.includes('[Familiar:') &&
          !childMap.has(p.id) &&
          (notes.includes(`Parada con ${p.client.full_name}`) || p.client.address_text === app.client.address_text)
      );
      if (possibleParent) {
        const isUnified = notes.includes('(Cuenta Unificada)') || notes.includes('[UNIFIED_BILL]');
        childMap.set(app.id, { parentId: possibleParent.id, isUnified });
      }
    }
  }

  // Pass 2: Group children under primary appointments
  const primaryApps = allApps.filter((a) => !childMap.has(a.id));
  const stops: PhysicalStop[] = [];

  for (const primary of primaryApps) {
    const unifiedChildren: AppointmentWithDetails[] = [];
    const separateChildren: AppointmentWithDetails[] = [];

    for (const app of allApps) {
      const childInfo = childMap.get(app.id);
      if (childInfo && childInfo.parentId === primary.id) {
        if (childInfo.isUnified) {
          unifiedChildren.push(app);
        } else {
          separateChildren.push(app);
        }
      }
    }

    const totalStopPrice =
      Number(primary.price || 0) +
      unifiedChildren.reduce((sum, c) => sum + Number(c.price || 0), 0);

    const isPrimaryFinished =
      primary.status === 'completada' || primary.status === 'no_asistio' || primary.status === 'cancelada';
    const allUnifiedFinished =
      unifiedChildren.length === 0 ||
      unifiedChildren.every(
        (c) => c.status === 'completada' || c.status === 'no_asistio' || c.status === 'cancelada'
      );
    const allSeparateFinished =
      separateChildren.length === 0 ||
      separateChildren.every(
        (c) => c.status === 'completada' || c.status === 'no_asistio' || c.status === 'cancelada'
      );

    const allFinished = isPrimaryFinished && allUnifiedFinished && allSeparateFinished;
    const hasActiveUnified = unifiedChildren.some(
      (c) => c.status !== 'completada' && c.status !== 'cancelada'
    );

    stops.push({
      id: primary.id,
      primaryAppointment: primary,
      unifiedFamilyAppointments: unifiedChildren,
      separateFamilyAppointments: separateChildren,
      totalStopPrice,
      allFinished,
      hasActiveUnified,
    });
  }

  // Any orphaned child appointment without matching parent is shown as its own stop
  for (const [childId, info] of childMap.entries()) {
    const parentExists = primaryApps.some((p) => p.id === info.parentId);
    if (!parentExists) {
      const orphan = allApps.find((a) => a.id === childId);
      if (orphan) {
        stops.push({
          id: orphan.id,
          primaryAppointment: orphan,
          unifiedFamilyAppointments: [],
          separateFamilyAppointments: [],
          totalStopPrice: Number(orphan.price || 0),
          allFinished:
            orphan.status === 'completada' || orphan.status === 'no_asistio' || orphan.status === 'cancelada',
          hasActiveUnified: false,
        });
      }
    }
  }

  return stops;
}

function BarberDashboardContent() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DashboardTab>('ruta');

  // Custom Styled Confirmation Modal State (replaces native window.confirm)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    variant?: 'danger' | 'warning' | 'primary';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const closeConfirmModal = () => {
    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
  };

  // Service Closure & Payment Modal State (Supports Multi-Transfer Breakdown & Unified Family Bills)
  const [closureModal, setClosureModal] = useState<{
    isOpen: boolean;
    appointment: AppointmentWithDetails | null;
    unifiedAppointments?: AppointmentWithDetails[];
    totalAmount?: number;
    paymentMethod: PaymentMethod;
    cashAmount: number;
    transfers: TransferItem[];
    error: string | null;
  }>({
    isOpen: false,
    appointment: null,
    unifiedAppointments: [],
    totalAmount: 0,
    paymentMethod: 'efectivo',
    cashAmount: 0,
    transfers: [],
    error: null,
  });

  const closeClosureModal = () => {
    setClosureModal((prev) => ({
      ...prev,
      isOpen: false,
      appointment: null,
      unifiedAppointments: [],
      totalAmount: 0,
      error: null,
      transfers: [],
    }));
  };

  const handleLogout = () => {
    setConfirmModal({
      isOpen: true,
      title: '¿Cerrar Sesión?',
      message: `¿Estás seguro de que deseas salir del Panel de Control de ${barberConfig?.business_name || 'BarberRuta'}?`,
      confirmText: 'Cerrar Sesión',
      variant: 'danger',
      onConfirm: async () => {
        closeConfirmModal();
        await logoutAdmin();
        router.push('/login');
        router.refresh();
      },
    });
  };

  // Dates state (initialized directly with current local date to eliminate race conditions)
  const [selectedDate, setSelectedDate] = useState<string>(getTodayString);
  const [todayStr, setTodayStr] = useState<string>(getTodayString);
  const [tomorrowStr, setTomorrowStr] = useState<string>(getTomorrowString);
  const [currentMonth, setCurrentMonth] = useState<string>(getCurrentMonthString);

  // Tab 1: Ruta
  const [appointments, setAppointments] = useState<AppointmentWithDetails[]>([]);
  const [isLoadingAppointments, setIsLoadingAppointments] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [showFinishedAppointments, setShowFinishedAppointments] = useState(false);

  // Tab 2: Recordatorios
  const [tomorrowAppointments, setTomorrowAppointments] = useState<AppointmentWithDetails[]>([]);
  const [isLoadingTomorrow, setIsLoadingTomorrow] = useState(false);

  // Tab 3: Clientes
  const [clients, setClients] = useState<ClientWithStats[]>([]);
  const [clientSearch, setClientSearch] = useState('');
  const [filterNeedsRecovery, setFilterNeedsRecovery] = useState(false);
  const [isLoadingClients, setIsLoadingClients] = useState(false);

  // Tab 4: Finanzas
  const [financialReport, setFinancialReport] = useState<FinancialReport | null>(null);
  const [isLoadingFinances, setIsLoadingFinances] = useState(false);

  const handlePrevMonth = () => {
    const [y, m] = currentMonth.split('-').map(Number);
    const prevDate = new Date(y, m - 2, 1);
    const prevY = prevDate.getFullYear();
    const prevM = String(prevDate.getMonth() + 1).padStart(2, '0');
    setCurrentMonth(`${prevY}-${prevM}`);
  };

  const handleNextMonth = () => {
    const [y, m] = currentMonth.split('-').map(Number);
    const nextDate = new Date(y, m, 1);
    const nextY = nextDate.getFullYear();
    const nextM = String(nextDate.getMonth() + 1).padStart(2, '0');
    setCurrentMonth(`${nextY}-${nextM}`);
  };

  // Authenticated barber session (Multi-tenant)
  const [barberSession, setBarberSession] = useState<AdminSession | null>(null);
  const [isSessionReady, setIsSessionReady] = useState(false);
  const barberId =
    barberSession?.id && barberSession.id !== 'default-admin-01'
      ? barberSession.id
      : null;

  // Tab 5: Ajustes
  const [barberConfig, setBarberConfig] = useState<BarberConfig | null>(null);
  const [configForm, setConfigForm] = useState<Partial<BarberConfig>>({});
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configSuccessMsg, setConfigSuccessMsg] = useState<string | null>(null);
  const [isSavingBaseLocation, setIsSavingBaseLocation] = useState(false);
  const [baseLocationSaved, setBaseLocationSaved] = useState(false);
  const [baseLocationSuccess, setBaseLocationSuccess] = useState<string | null>(null);

  // Cuentas de Transferencia Bancaria Dinámicas
  const [banksList, setBanksList] = useState<CustomBankConfig[]>(DEFAULT_CUSTOM_BANKS);
  const [newBankName, setNewBankName] = useState('');
  const [editingBank, setEditingBank] = useState<{ id: string; label: string } | null>(null);
  const [isSavingBanks, setIsSavingBanks] = useState(false);
  const [banksSuccessMsg, setBanksSuccessMsg] = useState<string | null>(null);

  // Tema Visual: Modo Oscuro (predeterminado) vs. Modo Claro (luz solar en calle)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    try {
      const saved = (localStorage.getItem('barber_theme') as 'dark' | 'light') || 'dark';
      setTheme(saved);
      document.documentElement.setAttribute('data-theme', saved);
      if (saved === 'light') {
        document.documentElement.classList.add('theme-light');
      } else {
        document.documentElement.classList.remove('theme-light');
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, []);

  const handleToggleTheme = (newTheme?: 'dark' | 'light') => {
    const target = newTheme || (theme === 'dark' ? 'light' : 'dark');
    setTheme(target);
    try {
      localStorage.setItem('barber_theme', target);
    } catch {}
    document.documentElement.setAttribute('data-theme', target);
    if (target === 'light') {
      document.documentElement.classList.add('theme-light');
    } else {
      document.documentElement.classList.remove('theme-light');
    }
    showToast(
      target === 'light' ? 'Modo Claro Activado' : 'Modo Oscuro Activado',
      target === 'light'
        ? 'Optimizado para visibilidad bajo la luz del sol en calle.'
        : 'Modo oscuro de alto contraste activado.'
    );
  };

  // Dynamic active banks for payment closure modal
  const availableBanks = useMemo<{ id: string; label: string }[]>(() => {
    const list = barberConfig?.custom_banks && barberConfig.custom_banks.length > 0
      ? barberConfig.custom_banks
      : banksList;
    const active = list.filter((b) => b.active);
    return active.length > 0 ? active : DEFAULT_CUSTOM_BANKS;
  }, [barberConfig, banksList]);

  const [allServices, setAllServices] = useState<Service[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState(false);

  // Modal for New / Edit Service
  const [serviceModal, setServiceModal] = useState<{
    isOpen: boolean;
    isEditing: boolean;
    serviceId?: string;
    name: string;
    description: string;
    duration_minutes: number;
    price: number;
    active: boolean;
    error: string | null;
  }>({
    isOpen: false,
    isEditing: false,
    name: '',
    description: '',
    duration_minutes: 45,
    price: 25000,
    active: true,
    error: null,
  });

  // Modal for Spontaneous Walk-in Appointments
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);

  // Modal for In-Situ Family Services
  const [familyModalAppointment, setFamilyModalAppointment] = useState<AppointmentWithDetails | null>(null);

  // Toast notification state
  const [toastMessage, setToastMessage] = useState<{
    title: string;
    message: string;
    type?: 'success' | 'info' | 'error';
  } | null>(null);

  const showToast = (
    title: string,
    message: string,
    type: 'success' | 'info' | 'error' = 'success'
  ) => {
    setToastMessage({ title, message, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // 1. Contingency: Delay Alert Modal State
  const [delayModal, setDelayModal] = useState<{
    isOpen: boolean;
    appointment: AppointmentWithDetails | null;
    delayMinutes: number;
    reasonType: 'clima' | 'trafico' | 'mecanico' | 'personalizado';
    customReason: string;
  }>({
    isOpen: false,
    appointment: null,
    delayMinutes: 15,
    reasonType: 'clima',
    customReason: '',
  });

  // 2. Contingency: Cancel Modal State
  const [cancelModal, setCancelModal] = useState<{
    isOpen: boolean;
    appointment: AppointmentWithDetails | null;
    selectedReason: string;
    customReason: string;
    isSubmitting: boolean;
  }>({
    isOpen: false,
    appointment: null,
    selectedReason: 'Cancelado por el cliente',
    customReason: '',
    isSubmitting: false,
  });

  // 3. Contingency: Reschedule Modal State
  const [rescheduleModal, setRescheduleModal] = useState<{
    isOpen: boolean;
    appointment: AppointmentWithDetails | null;
    newDate: string;
    newTime: string;
    notifyWhatsapp: boolean;
    isSubmitting: boolean;
  }>({
    isOpen: false,
    appointment: null,
    newDate: '',
    newTime: '',
    notifyWhatsapp: true,
    isSubmitting: false,
  });

  // Synchronize dates if the day changes while the dashboard is open
  useEffect(() => {
    const today = getTodayString();
    const tomorrow = getTomorrowString();
    const month = getCurrentMonthString();

    setTodayStr((prev) => (prev !== today ? today : prev));
    setTomorrowStr((prev) => (prev !== tomorrow ? tomorrow : prev));
    setCurrentMonth((prev) => (prev !== month ? month : prev));
  }, []);

  // Check URL query on mount and resolve authenticated barber session
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const tabParam = searchParams.get('tab') as DashboardTab;
      if (tabParam && ['ruta', 'recordatorios', 'calendario', 'clientes', 'finanzas', 'ajustes'].includes(tabParam)) {
        setActiveTab(tabParam);
      }
    }

    let isCancelled = false;
    async function initSessionAndConfig() {
      let resolvedId: string | null = null;
      try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
          const data = await res.json();
          if (data?.authenticated && data.admin && !isCancelled) {
            setBarberSession(data.admin as AdminSession);
            if (data.admin.id && data.admin.id !== 'default-admin-01') {
              resolvedId = data.admin.id;
              await ensureBarberInitialized(data.admin.id, data.admin.fullName);
            }
          }
        }
      } catch (err) {
        console.warn('[Dashboard] Could not fetch /api/auth/me:', err);
      }

      try {
        const [cfg, svcs] = await Promise.all([
          getBarberConfig(resolvedId),
          getAllServices(resolvedId),
        ]);
        if (!isCancelled) {
          setBarberConfig(cfg);
          setConfigForm(cfg);
          if (cfg.custom_banks && cfg.custom_banks.length > 0) {
            setBanksList(cfg.custom_banks);
          }
          setAllServices(svcs);
        }
      } finally {
        if (!isCancelled) {
          setIsSessionReady(true);
        }
      }
    }

    initSessionAndConfig();
    return () => {
      isCancelled = true;
    };
  }, []);

  // Fetch appointments when selectedDate or barberId changes (Strict Date Filtering + Realtime)
  useEffect(() => {
    if (!selectedDate || !isSessionReady) return;
    let isCurrent = true;
    setIsLoadingAppointments(true);

    getAppointmentsByDate(selectedDate, barberId)
      .then((data) => {
        if (!isCurrent) return;
        const filtered = data.filter((a) => a.appointment_date === selectedDate);
        setAppointments(filtered);
        setIsLoadingAppointments(false);
      })
      .catch((err) => {
        if (!isCurrent) return;
        console.error('Error loading appointments:', err);
        setIsLoadingAppointments(false);
      });

    // Realtime listener for appointments
    const channel = supabase
      .channel(`dashboard-realtime-appointments-${selectedDate}-${barberId || 'all'}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'appointments',
        },
        () => {
          getAppointmentsByDate(selectedDate, barberId).then((data) => {
            if (!isCurrent) return;
            setAppointments(data.filter((a) => a.appointment_date === selectedDate));
          });
        }
      )
      .subscribe();

    return () => {
      isCurrent = false;
      supabase.removeChannel(channel);
    };
  }, [selectedDate, barberId, isSessionReady]);

  // Load Tab-specific data on tab switch
  useEffect(() => {
    if (!isSessionReady) return;
    if (activeTab === 'ruta' && selectedDate) {
      getAppointmentsByDate(selectedDate, barberId).then((data) => {
        setAppointments(data.filter((a) => a.appointment_date === selectedDate));
      });
    } else if (activeTab === 'recordatorios' && tomorrowStr) {
      setIsLoadingTomorrow(true);
      getAppointmentsByDate(tomorrowStr, barberId)
        .then((data) => {
          setTomorrowAppointments(data);
          setIsLoadingTomorrow(false);
        })
        .catch(() => setIsLoadingTomorrow(false));
    } else if (activeTab === 'clientes') {
      setIsLoadingClients(true);
      getClientsWithStats(clientSearch, barberId)
        .then((data) => {
          setClients(data);
          setIsLoadingClients(false);
        })
        .catch(() => setIsLoadingClients(false));
    } else if (activeTab === 'finanzas' && currentMonth) {
      setIsLoadingFinances(true);
      getMonthFinancialReport(currentMonth, barberId)
        .then((data) => {
          setFinancialReport(data);
          setIsLoadingFinances(false);
        })
        .catch(() => setIsLoadingFinances(false));
    } else if (activeTab === 'ajustes') {
      setIsLoadingServices(true);
      Promise.all([getBarberConfig(barberId), getAllServices(barberId)])
        .then(([cfg, svcs]) => {
          setBarberConfig(cfg);
          setConfigForm(cfg);
          if (cfg.custom_banks && cfg.custom_banks.length > 0) {
            setBanksList(cfg.custom_banks);
          }
          setAllServices(svcs);
          setIsLoadingServices(false);
        })
        .catch(() => setIsLoadingServices(false));
    }
  }, [activeTab, tomorrowStr, currentMonth, selectedDate, barberId, isSessionReady]);

  // Handle client search debounce
  useEffect(() => {
    if (activeTab !== 'clientes' || !isSessionReady) return;
    const timeout = setTimeout(() => {
      getClientsWithStats(clientSearch, barberId).then(setClients);
    }, 300);
    return () => clearTimeout(timeout);
  }, [clientSearch, activeTab, barberId, isSessionReady]);

  // Base URL for tracking links
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://barberruta.app';

  // =========================================================================
  // ACTIONS: Workflow & WhatsApp Triggers
  // =========================================================================

  const handleWalkInSuccess = (newApp: AppointmentWithDetails, walkInMode: 'en_sitio' | 'completada') => {
    // If appointment is for selectedDate, optimistically inject into list
    if (newApp.appointment_date === selectedDate) {
      setAppointments((prev) => {
        const exists = prev.some((a) => a.id === newApp.id);
        if (exists) return prev.map((a) => (a.id === newApp.id ? newApp : a));
        return [newApp, ...prev];
      });
    }

    showToast(
      walkInMode === 'completada' ? 'Servicio Cobrado y Finalizado' : 'Servicio Walk-in Iniciado',
      walkInMode === 'completada'
        ? `Se registró el cobro de ${formatCOP(Number(newApp.price))} a ${newApp.client?.full_name || 'Cliente'}.`
        : `Cliente ${newApp.client?.full_name || 'Espontáneo'} añadido en sitio a tu ruta.`
    );

    // Refresh monthly financial metrics
    if (currentMonth) {
      getMonthFinancialReport(currentMonth, barberId).then(setFinancialReport);
    }
  };

  const handleFamilyServiceSuccess = (newApp: AppointmentWithDetails, chargeMode: 'unificado' | 'separado') => {
    if (newApp.appointment_date === selectedDate) {
      setAppointments((prev) => {
        const exists = prev.some((a) => a.id === newApp.id);
        if (exists) return prev.map((a) => (a.id === newApp.id ? newApp : a));
        return [newApp, ...prev];
      });
    }

    showToast(
      'Servicio Familiar Registrado',
      chargeMode === 'unificado'
        ? `Se sumó ${newApp.service.name} (${formatCOP(Number(newApp.price))}) a la parada actual.`
        : `Se añadió ${newApp.service.name} con cobro separado.`
    );

    if (currentMonth) {
      getMonthFinancialReport(currentMonth, barberId).then(setFinancialReport);
    }
  };

  const handleActionConfirmada = async (app: AppointmentWithDetails) => {
    setActionLoadingId(app.id);
    const success = await updateAppointmentStatus(app.id, 'confirmada');
    setActionLoadingId(null);

    if (success) {
      setAppointments((prev) =>
        prev.map((a) => (a.id === app.id ? { ...a, status: 'confirmada' } : a))
      );
    }
  };

  const handleActionAlistando = async (app: AppointmentWithDetails) => {
    setActionLoadingId(app.id);
    const success = await updateAppointmentStatus(app.id, 'alistando');
    setActionLoadingId(null);

    if (success) {
      setAppointments((prev) =>
        prev.map((a) => (a.id === app.id ? { ...a, status: 'alistando' } : a))
      );

      const hasPhone = app.client.phone && !app.client.phone.startsWith('ESP-') && app.client.phone.replace(/\D/g, '').length >= 7;
      if (hasPhone) {
        const trackingUrl = `${baseUrl}/track/${app.tracking_token}`;
        const isLocal = app.service_mode === 'local';
        const msg = encodeURIComponent(
          isLocal
            ? `¡Hola ${app.client.full_name}! Ya estoy alistando y desinfectando mis herramientas para tu cita en el local. Puedes ver el estado aquí: ${trackingUrl}`
            : `¡Hola ${app.client.full_name}! Ya estoy alistando y desinfectando mis herramientas para ir a tu domicilio. Puedes ver el estado en vivo aquí: ${trackingUrl}`
        );
        window.open(`https://wa.me/57${app.client.phone.slice(-10)}?text=${msg}`, '_blank');
      }
    }
  };

  const handleActionEnCamino = async (app: AppointmentWithDetails) => {
    setActionLoadingId(app.id);
    const isLocal = app.service_mode === 'local';

    // Get current GPS position or fallback (only needed for domicilio)
    let coords: { lat: number; lng: number } | undefined = undefined;

    if (!isLocal && navigator.geolocation) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 6000 });
        });
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      } catch (err) {
        console.warn('Geolocation capture failed, using fallback.');
      }
    }

    const success = await updateAppointmentStatus(app.id, 'en_camino', coords);
    setActionLoadingId(null);

    if (success) {
      setAppointments((prev) =>
        prev.map((a) => (a.id === app.id ? { ...a, status: 'en_camino' } : a))
      );

      const hasPhone = app.client.phone && !app.client.phone.startsWith('ESP-') && app.client.phone.replace(/\D/g, '').length >= 7;
      if (hasPhone) {
        const trackingUrl = `${baseUrl}/track/${app.tracking_token}`;
        const msg = encodeURIComponent(
          isLocal
            ? `¡Hola ${app.client.full_name}! Ya es tu turno, te esperamos en la silla de ${barberConfig?.business_name || APP_NAME} (${barberConfig?.base_address || 'Sede Principal'}). 💈 Ver detalles: ${trackingUrl}`
            : `¡Voy en camino a tu ubicación! 🛵 Llego en aprox. ${formatTravelTime(app.travel_time_minutes)}. Sigue mi recorrido aquí: ${trackingUrl}`
        );
        window.open(`https://wa.me/57${app.client.phone.slice(-10)}?text=${msg}`, '_blank');
      }
    }
  };

  const handleActionEnSitio = async (app: AppointmentWithDetails) => {
    setActionLoadingId(app.id);
    const success = await updateAppointmentStatus(app.id, 'en_sitio');
    setActionLoadingId(null);

    if (success) {
      setAppointments((prev) =>
        prev.map((a) => (a.id === app.id ? { ...a, status: 'en_sitio' } : a))
      );

      const hasPhone = app.client.phone && !app.client.phone.startsWith('ESP-') && app.client.phone.replace(/\D/g, '').length >= 7;
      if (hasPhone) {
        const isLocal = app.service_mode === 'local';
        const msg = encodeURIComponent(
          isLocal
            ? `¡Hola ${app.client.full_name}! Ya iniciamos tu atención en el local. ✂️`
            : `¡Hola ${app.client.full_name}! Ya estoy afuera de tu domicilio. 📍`
        );
        window.open(`https://wa.me/57${app.client.phone.slice(-10)}?text=${msg}`, '_blank');
      }
    }
  };

  const handleActionCompletada = (
    app: AppointmentWithDetails,
    unifiedAppointments: AppointmentWithDetails[] = []
  ) => {
    const totalPrimary = Number(app.price || 0);
    const totalUnified = unifiedAppointments.reduce((sum, u) => sum + Number(u.price || 0), 0);
    const grandTotal = totalPrimary + totalUnified;

    const initialBank = (availableBanks[0]?.id as BankEntity) || 'nequi';
    setClosureModal({
      isOpen: true,
      appointment: app,
      unifiedAppointments,
      totalAmount: grandTotal,
      paymentMethod: 'efectivo',
      cashAmount: grandTotal,
      transfers: [
        {
          id: `tr-${Date.now()}-1`,
          bank: initialBank,
          amount: 0,
        },
      ],
      error: null,
    });
  };

  const handleAddTransferRow = () => {
    if (closureModal.transfers.length >= 3) return;
    const total = Number(closureModal.totalAmount || closureModal.appointment?.price || 0);
    const cash = closureModal.paymentMethod === 'mixto' ? Number(closureModal.cashAmount) || 0 : 0;
    const currentSum = closureModal.transfers.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const remaining = Math.max(0, total - (cash + currentSum));

    const usedBanks = new Set(closureModal.transfers.map((t) => t.bank));
    const nextBank =
      (availableBanks.find((b) => !usedBanks.has(b.id))?.id as BankEntity) ||
      (availableBanks[0]?.id as BankEntity) ||
      'otro';

    setClosureModal((prev) => ({
      ...prev,
      transfers: [
        ...prev.transfers,
        {
          id: `tr-${Date.now()}-${prev.transfers.length + 1}`,
          bank: nextBank,
          amount: remaining,
        },
      ],
      error: null,
    }));
  };

  const handleToggleBank = (id: string) => {
    setBanksList((prev) =>
      prev.map((b) => (b.id === id ? { ...b, active: !b.active } : b))
    );
  };

  const handleAddCustomBank = () => {
    const trimmed = newBankName.trim();
    if (!trimmed) return;
    const id = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '_');
    if (banksList.some((b) => b.id === id || b.label.toLowerCase() === trimmed.toLowerCase())) {
      showToast('Banco existente', 'Ya existe una cuenta con este nombre.', 'error');
      return;
    }
    setBanksList((prev) => [...prev, { id, label: trimmed, active: true }]);
    setNewBankName('');
  };

  const handleStartEditBank = (bank: CustomBankConfig) => {
    setEditingBank({ id: bank.id, label: bank.label });
  };

  const handleSaveEditBank = () => {
    if (!editingBank) return;
    const trimmed = editingBank.label.trim();
    if (!trimmed) {
      showToast('Nombre requerido', 'El nombre del banco no puede estar vacío.', 'error');
      return;
    }
    setBanksList((prev) =>
      prev.map((b) => (b.id === editingBank.id ? { ...b, label: trimmed } : b))
    );
    setEditingBank(null);
    showToast('Banco modificado', `Nombre actualizado a "${trimmed}". Recuerda guardar los cambios.`);
  };

  const handleCancelEditBank = () => {
    setEditingBank(null);
  };

  const handleDeleteBank = (id: string) => {
    if (banksList.length <= 1) {
      showToast('Acción no permitida', 'Debes conservar al menos una cuenta de transferencia.', 'error');
      return;
    }
    setBanksList((prev) => prev.filter((b) => b.id !== id));
  };

  const handleSaveBanks = async () => {
    if (!barberConfig?.id) return;
    setIsSavingBanks(true);
    const res = await updateBarberConfig(barberConfig.id, {
      custom_banks: banksList,
    }, barberId);
    setIsSavingBanks(false);
    if (res.success && res.data) {
      setBarberConfig(res.data);
      setBanksSuccessMsg('¡Cuentas de transferencia guardadas con éxito!');
      showToast('Cuentas Guardadas', 'Tus bancos de transferencia se actualizaron correctamente.');
      setTimeout(() => setBanksSuccessMsg(null), 3000);
    } else {
      showToast('Error', res.error || 'No se pudieron guardar las cuentas.', 'error');
    }
  };

  const handleRemoveTransferRow = (id: string) => {
    if (closureModal.transfers.length <= 1) return;
    setClosureModal((prev) => ({
      ...prev,
      transfers: prev.transfers.filter((t) => t.id !== id),
      error: null,
    }));
  };

  const handleUpdateTransferRow = (id: string, updates: Partial<TransferItem>) => {
    setClosureModal((prev) => ({
      ...prev,
      transfers: prev.transfers.map((t) => (t.id === id ? { ...t, ...updates } : t)),
      error: null,
    }));
  };

  const handleFillTransferRemaining = (targetId: string) => {
    const total = Number(closureModal.totalAmount || closureModal.appointment?.price || 0);
    const cash = closureModal.paymentMethod === 'mixto' ? Number(closureModal.cashAmount) || 0 : 0;
    const otherTransfers = closureModal.transfers
      .filter((t) => t.id !== targetId)
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const remaining = Math.max(0, total - (cash + otherTransfers));

    setClosureModal((prev) => ({
      ...prev,
      transfers: prev.transfers.map((t) => (t.id === targetId ? { ...t, amount: remaining } : t)),
      error: null,
    }));
  };

  const handleConfirmServiceClosure = async () => {
    if (!closureModal.appointment) return;
    const app = closureModal.appointment;
    const unifiedChildren = closureModal.unifiedAppointments || [];
    const total = Number(closureModal.totalAmount || app.price || 0);

    const cash = closureModal.paymentMethod === 'transferencia' ? 0 : Number(closureModal.cashAmount) || 0;
    const sumTransfers = closureModal.paymentMethod === 'efectivo'
      ? 0
      : closureModal.transfers.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    if (closureModal.paymentMethod === 'transferencia') {
      if (sumTransfers !== total) {
        setClosureModal((prev) => ({
          ...prev,
          error: `El total de las transferencias (${formatCOP(sumTransfers)}) debe ser exactamente igual a la tarifa total de la visita (${formatCOP(total)}).`,
        }));
        return;
      }
    } else if (closureModal.paymentMethod === 'mixto') {
      const sumTotal = cash + sumTransfers;
      if (sumTotal !== total) {
        setClosureModal((prev) => ({
          ...prev,
          error: `La suma de efectivo y transferencias (${formatCOP(sumTotal)}) debe ser exactamente igual a la tarifa total de la visita (${formatCOP(total)}).`,
        }));
        return;
      }
    }

    const activeTransfers = closureModal.paymentMethod === 'efectivo'
      ? []
      : closureModal.transfers.filter((t) => Number(t.amount) > 0);

    setActionLoadingId(app.id);

    let success = false;
    if (unifiedChildren.length > 0) {
      success = await completeStopWithFamilyAppointments(
        app.id,
        app.client_id,
        unifiedChildren.map((c) => ({ id: c.id, clientId: c.client_id })),
        {
          payment_method: closureModal.paymentMethod,
          cash_amount: cash,
          transfer_amount: sumTransfers,
          transfer_breakdown: activeTransfers,
        }
      );
    } else {
      success = await completeAppointment(app.id, app.client_id, {
        payment_method: closureModal.paymentMethod,
        cash_amount: cash,
        transfer_amount: sumTransfers,
        transfer_breakdown: activeTransfers,
      });
    }

    setActionLoadingId(null);

    if (success) {
      const completedIds = new Set([app.id, ...unifiedChildren.map((c) => c.id)]);
      setAppointments((prev) =>
        prev.map((a) =>
          completedIds.has(a.id)
            ? {
                ...a,
                status: 'completada',
                payment_method: closureModal.paymentMethod,
                cash_amount: a.id === app.id ? cash : 0,
                transfer_amount: a.id === app.id ? sumTransfers : 0,
                transfer_breakdown: a.id === app.id ? activeTransfers : [],
              }
            : a
        )
      );

      closeClosureModal();

      showToast(
        unifiedChildren.length > 0 ? 'Visita Familiar Cobrada' : 'Servicio Cobrado',
        unifiedChildren.length > 0
          ? `Se completaron ${1 + unifiedChildren.length} servicios en la parada de ${app.client.full_name} por un total de ${formatCOP(total)}.`
          : `El cobro de ${app.client.full_name} por ${formatCOP(total)} fue registrado con éxito.`
      );

      if (currentMonth) {
        getMonthFinancialReport(currentMonth).then(setFinancialReport);
      }
    } else {
      setClosureModal((prev) => ({
        ...prev,
        error: 'Ocurrió un error al registrar el cobro en la base de datos.',
      }));
    }
  };

  const handleActionNoAsistio = (app: AppointmentWithDetails) => {
    setConfirmModal({
      isOpen: true,
      title: '¿Registrar Inasistencia?',
      message: `¿Confirmas marcar inasistencia para ${app.client.full_name}? Se registrará una penalización en su historial de cliente.`,
      confirmText: 'Marcar No Asistió',
      variant: 'danger',
      onConfirm: async () => {
        closeConfirmModal();
        setActionLoadingId(app.id);
        const success = await markNoShowAppointment(app.id, app.client_id);
        setActionLoadingId(null);

        if (success) {
          setAppointments((prev) =>
            prev.map((a) => (a.id === app.id ? { ...a, status: 'no_asistio' } : a))
          );
        }
      },
    });
  };

  // --- Contingency Handlers (Fase 9: Clima/Tráfico, Cancelación y Reprogramación) ---
  const getTomorrowDateString = (baseDateStr: string) => {
    if (!baseDateStr) return tomorrowStr;
    const [y, m, d] = baseDateStr.split('-').map(Number);
    const next = new Date(y, m - 1, d + 1);
    const yy = next.getFullYear();
    const mm = String(next.getMonth() + 1).padStart(2, '0');
    const dd = String(next.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  const getDelayMessageText = (modal: typeof delayModal) => {
    if (!modal.appointment) return '';
    const clientName = modal.appointment.client.full_name;
    const time = modal.appointment.start_time.slice(0, 5);
    const mins = modal.delayMinutes;
    let reasonText = 'las fuertes lluvias y condiciones del clima';
    if (modal.reasonType === 'trafico') {
      reasonText = 'congestión y tráfico pesado en la vía';
    } else if (modal.reasonType === 'mecanico') {
      reasonText = 'un pequeño inconveniente mecánico en la moto';
    }
    if (modal.customReason.trim()) {
      reasonText += ` (${modal.customReason.trim()})`;
    }
    const businessName = barberConfig?.business_name || 'BarberRuta';
    return `¡Hola ${clientName}! Te escribe tu barbero de ${businessName} 💈. Debido a ${reasonText}, tendré un retraso estimado de aprox. ${mins} minutos para tu cita de las ${time}. ¡Te mantengo al tanto! Gracias por tu paciencia y comprensión.`;
  };

  const handleOpenDelayModal = (app: AppointmentWithDetails) => {
    setDelayModal({
      isOpen: true,
      appointment: app,
      delayMinutes: 15,
      reasonType: 'clima',
      customReason: '',
    });
  };

  const handleSendDelayWhatsApp = () => {
    if (!delayModal.appointment) return;
    const app = delayModal.appointment;
    const msg = encodeURIComponent(getDelayMessageText(delayModal));
    window.open(`https://wa.me/57${app.client.phone.slice(-10)}?text=${msg}`, '_blank');
    setDelayModal((prev) => ({ ...prev, isOpen: false }));
    showToast('Aviso de Retraso Preparado', 'Se abrió WhatsApp con el mensaje listo para enviar al cliente.');
  };

  const handleOpenCancelModal = (app: AppointmentWithDetails) => {
    setCancelModal({
      isOpen: true,
      appointment: app,
      selectedReason: 'Cancelado por el cliente',
      customReason: '',
      isSubmitting: false,
    });
  };

  const handleConfirmCancelAppointment = async () => {
    if (!cancelModal.appointment) return;
    const app = cancelModal.appointment;
    const finalReason =
      cancelModal.selectedReason === 'Otro motivo'
        ? cancelModal.customReason.trim() || 'Cancelada por el cliente'
        : cancelModal.selectedReason;

    setCancelModal((prev) => ({ ...prev, isSubmitting: true }));
    const success = await cancelAppointment(app.id, finalReason);
    setCancelModal((prev) => ({ ...prev, isSubmitting: false, isOpen: false }));

    if (success) {
      setAppointments((prev) =>
        prev.map((a) =>
          a.id === app.id
            ? {
                ...a,
                status: 'cancelada',
                notes: `Cancelada: ${finalReason}`,
                cancellation_reason: finalReason,
              }
            : a
        )
      );
      showToast('Cita Cancelada', `La cita de ${app.client.full_name} fue marcada como cancelada.`);
      if (currentMonth) {
        getMonthFinancialReport(currentMonth).then(setFinancialReport);
      }
    } else {
      showToast('Error al Cancelar', 'No se pudo actualizar el estado de la cita en la base de datos.', 'error');
    }
  };

  const handleOpenRescheduleModal = (app: AppointmentWithDetails) => {
    setRescheduleModal({
      isOpen: true,
      appointment: app,
      newDate: app.appointment_date,
      newTime: app.start_time.slice(0, 5),
      notifyWhatsapp: true,
      isSubmitting: false,
    });
  };

  const handleConfirmRescheduleAppointment = async () => {
    if (!rescheduleModal.appointment || !rescheduleModal.newDate || !rescheduleModal.newTime) return;
    const app = rescheduleModal.appointment;
    const newDate = rescheduleModal.newDate;
    const newTime = rescheduleModal.newTime;

    setRescheduleModal((prev) => ({ ...prev, isSubmitting: true }));
    const success = await rescheduleAppointment(
      app.id,
      newDate,
      newTime,
      app.service.duration_minutes
    );
    setRescheduleModal((prev) => ({ ...prev, isSubmitting: false, isOpen: false }));

    if (success) {
      if (rescheduleModal.notifyWhatsapp) {
        const businessName = barberConfig?.business_name || 'BarberRuta';
        const msg = encodeURIComponent(
          `¡Hola ${app.client.full_name}! Tu cita con ${businessName} ha sido reprogramada con éxito para el día ${newDate} a las ${newTime.slice(0, 5)}. ¡Te esperamos!`
        );
        window.open(`https://wa.me/57${app.client.phone.slice(-10)}?text=${msg}`, '_blank');
      }

      if (newDate !== selectedDate) {
        setAppointments((prev) => prev.filter((a) => a.id !== app.id));
        showToast(
          'Cita Reprogramada',
          `La cita de ${app.client.full_name} se movió para el ${newDate} a las ${newTime}.`
        );
      } else {
        setAppointments((prev) =>
          [...prev.map((a) => (a.id === app.id ? { ...a, start_time: `${newTime}:00`, status: 'confirmada' as AppointmentStatus } : a))]
            .sort((x, y) => x.start_time.localeCompare(y.start_time))
        );
        showToast(
          'Horario Actualizado',
          `La cita de ${app.client.full_name} se reprogramó para las ${newTime}.`
        );
      }

      // Re-fetch in background to ensure total synchronization
      getAppointmentsByDate(selectedDate, barberId).then((data) => {
        setAppointments(data.filter((a) => a.appointment_date === selectedDate));
      });
    } else {
      showToast('Error al Reprogramar', 'No se pudo reprogramar la cita en la base de datos.', 'error');
    }
  };

  const handleSendReminder = async (app: AppointmentWithDetails) => {
    const trackingUrl = `${baseUrl}/track/${app.tracking_token}`;
    const msg = encodeURIComponent(
      `Hola ${app.client.full_name}, te recuerdo tu cita de barbería a domicilio mañana a las ${app.start_time.slice(0, 5)} (${app.service.name}). Si no puedes recibirnos, avísanos con tiempo para reasignar el espacio. Tracking: ${trackingUrl}`
    );

    await markWhatsAppNotified(app.id);
    setTomorrowAppointments((prev) =>
      prev.map((a) => (a.id === app.id ? { ...a, whatsapp_notified: true } : a))
    );

    window.open(`https://wa.me/57${app.client.phone.slice(-10)}?text=${msg}`, '_blank');
  };

  const handleSendRecovery = (client: ClientWithStats) => {
    const msg = encodeURIComponent(
      `¡Hola ${client.full_name}! Hace tiempo no pasamos a dejarte al 100%. 💈 ¿Te agendamos un espacio a domicilio esta semana?`
    );
    window.open(`https://wa.me/57${client.phone.slice(-10)}?text=${msg}`, '_blank');
  };

  // --- Handlers for Tab 5: Ajustes ---
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    setConfigSuccessMsg(null);

    const res = await updateBarberConfig(barberConfig?.id || 'default', configForm, barberId);
    setIsSavingConfig(false);

    if (res.success && res.data) {
      setBarberConfig(res.data);
      setConfigForm(res.data);
      setConfigSuccessMsg('✓ ¡Configuración operativa guardada en Supabase!');
      setTimeout(() => setConfigSuccessMsg(null), 3500);
    } else {
      showToast('Error al guardar ajustes', res.error || 'No se pudo actualizar la configuración.', 'error');
    }
  };

  const handleSaveBaseLocation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingBaseLocation(true);
    setBaseLocationSuccess(null);

    const baseAddress = configForm.base_address?.trim() || 'Casa Principal';
    const baseLat = Number(configForm.base_lat ?? 8.7509);
    const baseLng = Number(configForm.base_lng ?? -75.8814);

    const res = await updateBarberConfig(barberConfig?.id || 'default', {
      base_address: baseAddress,
      base_lat: baseLat,
      base_lng: baseLng,
    }, barberId);
    setIsSavingBaseLocation(false);

    if (res.success && res.data) {
      setBarberConfig(res.data);
      setConfigForm((prev) => ({
        ...prev,
        id: res.data!.id,
        base_address: res.data!.base_address,
        base_lat: res.data!.base_lat,
        base_lng: res.data!.base_lng,
      }));
      setBaseLocationSaved(true);
      setBaseLocationSuccess('¡Ubicación base y coordenadas guardadas con éxito!');
      setTimeout(() => {
        setBaseLocationSaved(false);
        setBaseLocationSuccess(null);
      }, 3000);
    } else {
      showToast('Error al guardar ubicación', res.error || 'No se pudo guardar la ubicación base.', 'error');
    }
  };

  const handleToggleService = async (service: Service) => {
    const newActive = !service.active;
    const success = await toggleServiceActive(service.id, newActive);
    if (success) {
      setAllServices((prev) =>
        prev.map((s) => (s.id === service.id ? { ...s, active: newActive } : s))
      );
    }
  };

  const handleOpenNewServiceModal = () => {
    setServiceModal({
      isOpen: true,
      isEditing: false,
      name: '',
      description: '',
      duration_minutes: 45,
      price: 25000,
      active: true,
      error: null,
    });
  };

  const handleOpenEditServiceModal = (service: Service) => {
    setServiceModal({
      isOpen: true,
      isEditing: true,
      serviceId: service.id,
      name: service.name,
      description: service.description || '',
      duration_minutes: service.duration_minutes,
      price: service.price,
      active: service.active,
      error: null,
    });
  };

  const handleDeleteServiceClick = (service: Service) => {
    setConfirmModal({
      isOpen: true,
      title: '¿Eliminar Servicio?',
      message: `¿Estás seguro de que deseas eliminar permanentemente el servicio "${service.name}"? Los clientes ya no podrán seleccionarlo para agendar.`,
      confirmText: 'Sí, Eliminar',
      variant: 'danger',
      onConfirm: async () => {
        closeConfirmModal();
        const res = await deleteService(service.id);
        if (res.success) {
          setAllServices((prev) => prev.filter((s) => s.id !== service.id));
        } else {
          setConfirmModal({
            isOpen: true,
            title: 'No se pudo eliminar el servicio',
            message:
              res.error ||
              'El servicio no pudo ser eliminado porque tiene citas registradas en el historial. Te sugerimos pausarlo/desactivarlo para que no aparezca en agendamientos futuros.',
            confirmText: 'Entendido',
            variant: 'warning',
            onConfirm: closeConfirmModal,
          });
        }
      },
    });
  };

  const handleSaveServiceModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceModal.name.trim()) {
      setServiceModal((prev) => ({ ...prev, error: 'Por favor ingresa un nombre para el servicio.' }));
      return;
    }
    if (serviceModal.duration_minutes <= 0) {
      setServiceModal((prev) => ({ ...prev, error: 'La duración debe ser mayor a 0 minutos.' }));
      return;
    }
    if (serviceModal.price < 0) {
      setServiceModal((prev) => ({ ...prev, error: 'El precio no puede ser negativo.' }));
      return;
    }

    if (serviceModal.isEditing && serviceModal.serviceId) {
      const res = await updateService(serviceModal.serviceId, {
        name: serviceModal.name,
        description: serviceModal.description || null,
        duration_minutes: serviceModal.duration_minutes,
        price: serviceModal.price,
        active: serviceModal.active,
      });

      if (res.success && res.service) {
        setAllServices((prev) =>
          prev.map((s) => (s.id === res.service!.id ? res.service! : s))
        );
        setServiceModal((prev) => ({ ...prev, isOpen: false }));
      } else {
        setServiceModal((prev) => ({ ...prev, error: res.error || 'Error al actualizar servicio.' }));
      }
    } else {
      const res = await createService({
        name: serviceModal.name,
        description: serviceModal.description || undefined,
        duration_minutes: serviceModal.duration_minutes,
        price: serviceModal.price,
        active: serviceModal.active,
      }, barberId);

      if (res.success && res.service) {
        setAllServices((prev) => [...prev, res.service!]);
        setServiceModal((prev) => ({ ...prev, isOpen: false }));
      } else {
        setServiceModal((prev) => ({ ...prev, error: res.error || 'Error al crear servicio.' }));
      }
    }
  };

  // Day Stats Calculation
  const dayStats = useMemo(() => {
    let completed = 0;
    let travelMins = 0;
    let projectedRev = 0;
    let noShows = 0;

    for (const a of appointments) {
      if (a.status !== 'cancelada') {
        travelMins += a.travel_time_minutes || 0;
        projectedRev += Number(a.price || 0);
      }
      if (a.status === 'completada') completed++;
      if (a.status === 'no_asistio') noShows++;
    }

    return {
      total: appointments.length,
      completed,
      travelMins,
      projectedRev,
      noShows,
    };
  }, [appointments]);

  // Physical Stops Grouping: groups primary appointments with their in-situ family services
  const physicalStops = useMemo(() => {
    return groupAppointmentsIntoStops(appointments);
  }, [appointments]);

  const activeStops = useMemo(
    () => physicalStops.filter((stop) => !stop.allFinished),
    [physicalStops]
  );

  const finishedStops = useMemo(
    () => physicalStops.filter((stop) => stop.allFinished),
    [physicalStops]
  );

  // Filtered clients for recovery
  const displayedClients = useMemo(() => {
    if (!filterNeedsRecovery) return clients;
    return clients.filter((c) => c.needsRecovery);
  }, [clients, filterNeedsRecovery]);

  const renderPhysicalStopCard = (stop: PhysicalStop, stopIndex: number) => {
    const app = stop.primaryAppointment;
    const isCompleted = stop.allFinished;
    const isNoShow = app.status === 'no_asistio';
    const isCancelled = app.status === 'cancelada';
    const isFinished = stop.allFinished;
    const isActionLoading = actionLoadingId === app.id;

    const hasFamilyServices =
      stop.unifiedFamilyAppointments.length > 0 || stop.separateFamilyAppointments.length > 0;
    const totalServicesCount = 1 + stop.unifiedFamilyAppointments.length + stop.separateFamilyAppointments.length;

    const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${app.client.lat},${app.client.lng}`;
    const trackingUrl = `${baseUrl}/track/${app.tracking_token}`;

    return (
      <div
        key={stop.id}
        className={`bg-neutral-900/90 border rounded-3xl p-5 sm:p-6 shadow-xl transition-all space-y-4 ${
          isCompleted
            ? 'border-emerald-500/30 opacity-75'
            : isNoShow
            ? 'border-rose-500/30 opacity-60'
            : isCancelled
            ? 'border-neutral-800 opacity-60 bg-neutral-950/60'
            : hasFamilyServices
            ? 'border-blue-500/40 hover:border-blue-500/60 shadow-blue-500/5'
            : 'border-neutral-800 hover:border-neutral-700'
        }`}
      >
        {/* Header: Stop index, Time, Travel Time, Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800/80 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-xl bg-amber-500/20 text-amber-400 font-extrabold text-xs flex items-center justify-center border border-amber-500/30">
              #{stopIndex + 1}
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-extrabold text-white">
                {app.start_time.slice(0, 5)} - {app.end_time.slice(0, 5)}
              </span>
              {app.service_mode === 'local' ? (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[11px] font-bold flex items-center gap-1">
                  💈 En Local
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[11px] font-bold flex items-center gap-1">
                  🛵 Domicilio
                </span>
              )}
              {hasFamilyServices ? (
                <span className="px-2.5 py-0.5 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[11px] font-bold flex items-center gap-1">
                  <Users className="w-3 h-3 text-blue-400" />
                  Parada Familiar ({totalServicesCount} servicios)
                </span>
              ) : app.notes?.includes('[Walk-in]') || app.travel_time_minutes === 0 ? (
                <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold flex items-center gap-1">
                  ⚡ Walk-in
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 text-[11px] font-mono flex items-center gap-1">
                  🛵 ~{formatTravelTime(app.travel_time_minutes)} viaje
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {isCompleted && app.payment_method && (
              <span className="px-2 py-0.5 rounded-lg bg-neutral-800 text-[10px] font-semibold text-neutral-300 border border-neutral-700">
                {app.payment_method === 'efectivo'
                  ? '💵 Efectivo'
                  : app.payment_method === 'transferencia'
                  ? '📱 Transferencia'
                  : '🔀 Mixto'}
              </span>
            )}
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                isCompleted
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : isNoShow
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  : isCancelled
                  ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                  : app.status === 'en_camino'
                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30 animate-pulse'
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              }`}
            >
              {isCancelled ? '❌ Cancelada' : isCompleted ? '✅ Visita Atendida' : app.status}
            </span>
          </div>
        </div>

        {/* Client & Service Info (Titular) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="sm:col-span-2 space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white flex items-center gap-1.5">
                {app.client.full_name}
                <span className="text-[10px] font-semibold text-neutral-400 bg-neutral-800 px-2 py-0.2 rounded-full">
                  Titular
                </span>
              </span>
              {app.client.phone.startsWith('ESP-') ? (
                <span className="text-neutral-500 font-mono text-[11px]">(Sin celular)</span>
              ) : (
                <span className="text-neutral-400 font-mono">({app.client.phone})</span>
              )}
            </div>
            <div className="text-neutral-300 flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {app.client.address_text}
                {app.client.address_reference && (
                  <span className="text-neutral-500 ml-1">
                    • Ref: {app.client.address_reference}
                  </span>
                )}
              </span>
            </div>
          </div>

          <div className="sm:text-right space-y-0.5">
            <div className="font-semibold text-neutral-200">{app.service.name}</div>
            <div className="text-sm font-bold text-emerald-400">
              {formatCOP(app.price)}
            </div>
            <div className="text-[11px] text-neutral-500">
              Duración: {app.service.duration_minutes} min
            </div>
          </div>
        </div>

        {/* CONTENEDOR DE SERVICIOS FAMILIARES ANIDADOS */}
        {hasFamilyServices && (
          <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-blue-500/25 space-y-2.5 animate-fadeIn">
            <div className="flex items-center justify-between text-xs pb-1 border-b border-neutral-800/80">
              <span className="font-bold text-blue-300 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-blue-400" />
                Servicios Adicionales en este Domicilio ({stop.unifiedFamilyAppointments.length + stop.separateFamilyAppointments.length})
              </span>
              <span className="text-[10px] text-neutral-400 font-mono">Misma Parada</span>
            </div>

            {/* Familiares con Cuenta Unificada */}
            {stop.unifiedFamilyAppointments.map((fam) => (
              <div
                key={fam.id}
                className="p-2.5 rounded-xl bg-neutral-900/90 border border-blue-500/30 flex items-center justify-between text-xs transition"
              >
                <div>
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>{fam.client.full_name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-semibold border border-blue-500/30">
                      Cuenta Unificada
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    {fam.service.name} • {fam.service.duration_minutes} min
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-emerald-400">{formatCOP(fam.price)}</div>
                  <span
                    className={`text-[10px] uppercase font-bold ${
                      fam.status === 'completada' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {fam.status === 'completada' ? '✓ Cobrado' : 'Pendiente'}
                  </span>
                </div>
              </div>
            ))}

            {/* Familiares con Cobro Separado */}
            {stop.separateFamilyAppointments.map((fam) => (
              <div
                key={fam.id}
                className="p-2.5 rounded-xl bg-neutral-900/90 border border-neutral-800 flex items-center justify-between text-xs transition"
              >
                <div>
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>{fam.client.full_name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 font-semibold border border-neutral-700">
                      Cobro Separado
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    {fam.service.name} • {fam.service.duration_minutes} min
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-emerald-400">{formatCOP(fam.price)}</span>
                  {fam.status !== 'completada' && (
                    <button
                      type="button"
                      onClick={() => handleActionCompletada(fam)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition shadow-sm cursor-pointer"
                    >
                      Cobrar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* BANNER TOTALIZADOR DE LA VISITA (Si hay servicios unificados) */}
        {stop.unifiedFamilyAppointments.length > 0 && (
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
            <div>
              <span className="font-bold text-emerald-400 flex items-center gap-1">
                <Receipt className="w-3.5 h-3.5" />
                Total Visita Unificada:
              </span>
              <div className="text-[11px] text-neutral-400">
                {formatCOP(app.price)} titular + {formatCOP(stop.totalStopPrice - Number(app.price))} familiares unificados
              </div>
            </div>
            <div className="text-lg font-black text-emerald-400">
              {formatCOP(stop.totalStopPrice)}
            </div>
          </div>
        )}

        {/* Motivo de Cancelación / Detalle si aplica */}
        {(isCancelled || isNoShow) && app.notes && (
          <div className="text-[11px] text-neutral-400 bg-neutral-950/80 border border-neutral-800 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
            <span className="font-semibold text-neutral-300">Detalle:</span>
            <span>{app.notes}</span>
          </div>
        )}

        {/* Botón Único de Navegación para la Parada */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-800/60">
          {app.service_mode === 'local' ? (
            <span className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-400 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              Cita presencial en el local
            </span>
          ) : (
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-amber-500/50 text-xs font-semibold text-amber-400 flex items-center gap-1.5 transition"
            >
              <Compass className="w-3.5 h-3.5" />
              Ir a este Domicilio (Maps/Waze)
            </a>
          )}

          <Link
            href={`/track/${app.tracking_token}`}
            target="_blank"
            className="px-3 py-1.5 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-400 hover:text-white flex items-center gap-1 transition"
          >
            <ExternalLink className="w-3 h-3" />
            Ver tracking titular
          </Link>
        </div>

        {/* Botón para Agregar Familiar en este Domicilio */}
        {!isCancelled && !isNoShow && (
          <div className="pt-2 border-t border-neutral-800/60">
            <button
              type="button"
              onClick={() => setFamilyModalAppointment(app)}
              className="w-full py-2 px-3 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-blue-300 hover:text-blue-200 text-xs font-bold flex items-center justify-center gap-2 transition shadow-sm active:scale-[0.99] cursor-pointer"
              title="Añadir corte o servicio adicional a un familiar en este mismo domicilio"
            >
              <Users className="w-4 h-4 text-blue-400" />
              <span>+ Agregar Familiar / Adicional en esta parada</span>
            </button>
          </div>
        )}

        {/* CONTINGENCY & RETRASOS / REPROGRAMACIÓN / CANCELACIÓN */}
        {!isFinished && (
          <div className="pt-2 border-t border-neutral-800/60 space-y-1.5">
            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">
              Contingencia & Imprevistos:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleOpenDelayModal(app)}
                className="py-2 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition shadow-sm"
              >
                <CloudRain className="w-3.5 h-3.5 shrink-0" />
                <span>Aviso Retraso (+15/+30m)</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenRescheduleModal(app)}
                className="py-2 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700/60 text-blue-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                <span>Reprogramar</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenCancelModal(app)}
                className="py-2 px-3 rounded-xl bg-neutral-800 hover:bg-rose-950/70 border border-neutral-700/60 hover:border-rose-800/60 text-rose-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span>Cancelar Cita</span>
              </button>
            </div>
          </div>
        )}

        {/* STATE MACHINE WORKFLOW BUTTONS */}
        {!isFinished && (
          <div className="pt-2 border-t border-neutral-800/60 space-y-2">
            <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
              {app.service_mode === 'local'
                ? 'Acciones de Turno en Local (Estado + WhatsApp):'
                : 'Acciones de Parada (Máquina de Estados + WhatsApp):'}
            </span>

            {app.service_mode === 'local' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionConfirmada(app)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    app.status === 'confirmada' || app.status === 'pendiente' || app.status === 'alistando'
                      ? 'bg-amber-500 text-neutral-950 font-bold'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Confirmada</span>
                </button>

                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionEnCamino(app)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    app.status === 'en_camino' || app.status === 'en_sitio'
                      ? 'bg-blue-500 text-white font-bold'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-blue-300'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5 shrink-0" />
                  <span>💈 En Silla / Tu Turno</span>
                </button>

                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionCompletada(app, stop.unifiedFamilyAppointments)}
                  className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {stop.unifiedFamilyAppointments.length > 0
                      ? `✅ Cobrar (${formatCOP(stop.totalStopPrice)})`
                      : '✅ Atendido'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionNoAsistio(app)}
                  className="py-2 px-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-800/80 text-rose-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>❌ No Asistió</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionAlistando(app)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    app.status === 'alistando'
                      ? 'bg-amber-500 text-neutral-950 font-bold'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  🛠️ Alistando
                </button>

                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionEnCamino(app)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    app.status === 'en_camino'
                      ? 'bg-blue-500 text-white font-bold'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-blue-300'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>🛵 En Camino</span>
                </button>

                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionEnSitio(app)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    app.status === 'en_sitio'
                      ? 'bg-emerald-500 text-neutral-950 font-bold'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-emerald-300'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  📍 En Sitio
                </button>

                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionCompletada(app, stop.unifiedFamilyAppointments)}
                  className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {stop.unifiedFamilyAppointments.length > 0
                      ? `✅ Cobrar Visita (${formatCOP(stop.totalStopPrice)})`
                      : '✅ Atendido'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => handleActionNoAsistio(app)}
                  className="py-2 px-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-800/80 text-rose-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  ❌ No Asistió
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col pb-20 sm:pb-8">
      {/* Top Header */}
      <header className="border-b border-neutral-800 bg-neutral-900/60 backdrop-blur px-4 py-3.5 sticky top-0 z-30">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/" className="hover:scale-105 transition shrink-0">
              <BrandLogo
                logoUrl={barberConfig?.logo_url}
                businessName={barberConfig?.business_name || APP_NAME}
                size="sm"
              />
            </Link>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold tracking-tight text-white flex items-center gap-1.5 truncate">
                <span className="truncate">{barberConfig?.business_name || APP_NAME}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-semibold shrink-0 hidden xs:inline-block sm:inline-block">Panel Barbero</span>
              </h1>
              <p className="text-[10px] text-neutral-400 truncate">Rutas en moto, estados y finanzas</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Theme Toggle (Sun / Moon) */}
            <button
              type="button"
              onClick={() => handleToggleTheme()}
              className="p-2 rounded-xl bg-neutral-950/80 hover:bg-neutral-800 border border-neutral-800 text-amber-400 hover:text-amber-300 transition active:scale-95 cursor-pointer shadow-sm flex items-center justify-center shrink-0"
              title={theme === 'dark' ? 'Cambiar a Modo Claro (Luz Solar en Calle)' : 'Cambiar a Modo Oscuro'}
              aria-label="Alternar tema visual"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-amber-500" />}
            </button>

            {barberSession?.role === 'superadmin' && (
              <Link
                href="/superadmin"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 text-xs font-bold transition shrink-0"
                title="Ir al Panel SuperAdmin"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">SuperAdmin</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setIsWalkInModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold transition shadow-md shadow-amber-500/20 active:scale-95 cursor-pointer"
              title="Registrar servicio espontáneo / walk-in"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>+ Walk-in</span>
            </button>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              En servicio
            </span>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 hover:text-rose-200 text-xs font-bold transition shadow-sm"
              title="Cerrar sesión de administrador"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs (Top & Mobile-friendly) */}
      <div className="border-b border-neutral-800 bg-neutral-900/40 px-4 sticky top-[61px] z-20 backdrop-blur">
        <div className="max-w-3xl mx-auto flex items-center gap-1.5 overflow-x-auto py-2 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('ruta')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'ruta'
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            Ruta ({dayStats.total})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('recordatorios')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'recordatorios'
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            Recordatorios
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('calendario')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'calendario'
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Calendario
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('clientes')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'clientes'
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Clientes
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('finanzas')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'finanzas'
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Finanzas
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ajustes')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'ajustes'
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Ajustes
          </button>
        </div>
      </div>

      {/* Main Content Area (Pocket-Friendly Centered Layout) */}
      <main className="max-w-3xl w-full mx-auto px-4 py-5 space-y-5 flex-1">
        {/* ================================================================= */}
        {/* TAB 1: RUTA DE HOY                                                */}
        {/* ================================================================= */}
        {activeTab === 'ruta' && (
          <div className="space-y-6">
            {/* Date filter bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-neutral-900/80 border border-neutral-800 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <Calendar className="w-5 h-5 text-amber-400" />
                <div>
                  <h2 className="text-sm font-bold text-white">Agenda Operativa</h2>
                  <p className="text-xs text-neutral-400">Selecciona la fecha para revisar la ruta</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsWalkInModalOpen(true)}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 active:scale-95 cursor-pointer"
                  title="Registrar servicio espontáneo / walk-in"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>+ Walk-in</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    selectedDate === todayStr
                      ? 'bg-amber-500/20 border border-amber-500/40 text-amber-400'
                      : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                  }`}
                >
                  Hoy
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-neutral-400 mb-1">
                  <span className="text-xs font-medium">Citas Hoy</span>
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <div className="text-xl sm:text-2xl font-bold text-white">{dayStats.total}</div>
                <p className="text-[11px] text-neutral-500 mt-0.5">{dayStats.completed} completadas</p>
              </div>

              <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-neutral-400 mb-1">
                  <span className="text-xs font-medium">Tiempo en Moto</span>
                  <Clock className="w-3.5 h-3.5 text-blue-400" />
                </div>
                <div className="text-xl sm:text-2xl font-bold text-white">{formatTravelTime(dayStats.travelMins)}</div>
                <p className="text-[11px] text-neutral-500 mt-0.5">Calculado con OSRM</p>
              </div>

              <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-neutral-400 mb-1">
                  <span className="text-xs font-medium">Proyectado</span>
                  <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                </div>
                <div className="text-lg sm:text-2xl font-bold text-emerald-400 truncate">
                  {formatCOP(dayStats.projectedRev)}
                </div>
                <p className="text-[11px] text-neutral-500 mt-0.5">Tarifa total del día</p>
              </div>

              <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-neutral-400 mb-1">
                  <span className="text-xs font-medium">No-Shows</span>
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                </div>
                <div className="text-xl sm:text-2xl font-bold text-rose-400">{dayStats.noShows}</div>
                <p className="text-[11px] text-neutral-500 mt-0.5">Inasistencias registradas</p>
              </div>
            </div>

            {/* List of Appointments */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-amber-400" />
                  Ruta del Día ({activeStops.length} parada{activeStops.length === 1 ? '' : 's'} pendiente{activeStops.length === 1 ? '' : 's'} • {appointments.length} servicios en total)
                </h3>
                <span className="text-[11px] text-neutral-400">Orden cronológico</span>
              </div>

              {isLoadingAppointments ? (
                <div className="py-12 text-center text-neutral-400 space-y-2 bg-neutral-900/40 rounded-3xl border border-neutral-800">
                  <Navigation className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
                  <p className="text-xs">Cargando ruta de citas...</p>
                </div>
              ) : appointments.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 bg-neutral-900/40 rounded-3xl border border-dashed border-neutral-800 p-6 space-y-3">
                  <Calendar className="w-8 h-8 text-neutral-600 mx-auto" />
                  <p className="text-sm font-semibold text-neutral-300">No hay citas agendadas para esta fecha</p>
                  <Link
                    href="/agendar"
                    className="inline-block px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold transition"
                  >
                    Agendar una Cita Ahora
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Paradas Físicas Activas / En Curso */}
                  {activeStops.length > 0 ? (
                    <div className="space-y-4">
                      {activeStops.map((stop, idx) => renderPhysicalStopCard(stop, idx))}
                    </div>
                  ) : (
                    <div className="p-6 rounded-3xl bg-neutral-900/60 border border-emerald-500/20 text-center space-y-2">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/20">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <h4 className="text-sm font-bold text-white">¡No tienes paradas pendientes para esta fecha!</h4>
                      <p className="text-xs text-neutral-400 max-w-sm mx-auto">
                        Todas las {finishedStops.length} paradas ({appointments.length} servicios) de la jornada fueron atendidas o gestionadas.
                      </p>
                    </div>
                  )}

                  {/* Bandeja Colapsable: Paradas Finalizadas / Atendidas del Día */}
                  {finishedStops.length > 0 && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setShowFinishedAppointments((prev) => !prev)}
                        className="w-full flex items-center justify-between p-4 rounded-2xl bg-neutral-900/80 hover:bg-neutral-900 border border-neutral-800 text-xs font-semibold text-neutral-300 transition shadow-sm group cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-6 h-6 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </div>
                          <span className="font-bold text-neutral-200">
                            Ver paradas finalizadas / atendidas del día ({finishedStops.length})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-neutral-400 group-hover:text-amber-400 text-[11px] transition">
                          <span>{showFinishedAppointments ? 'Ocultar' : 'Mostrar'}</span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                              showFinishedAppointments ? 'rotate-180 text-amber-400' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {showFinishedAppointments && (
                        <div className="space-y-4 mt-3 animate-fadeIn">
                          {finishedStops.map((stop, idx) => renderPhysicalStopCard(stop, idx + activeStops.length))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: RECORDATORIOS DE MAÑANA                                    */}
        {/* ================================================================= */}
        {activeTab === 'recordatorios' && (
          <div className="space-y-6">
            <div className="bg-neutral-900/80 border border-neutral-800 rounded-2xl p-5 space-y-1">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <BellRing className="w-4 h-4 text-amber-400" />
                Recordatorios para Mañana ({tomorrowStr})
              </h2>
              <p className="text-xs text-neutral-400">
                Envía con un clic el mensaje de WhatsApp a los clientes agendados para mañana para prevenir no-shows y asegurar su asistencia.
              </p>
            </div>

            {isLoadingTomorrow ? (
              <div className="py-12 text-center text-neutral-400 bg-neutral-900/40 rounded-3xl border border-neutral-800">
                <Navigation className="w-6 h-6 text-amber-400 animate-spin mx-auto mb-2" />
                <p className="text-xs">Cargando citas de mañana...</p>
              </div>
            ) : tomorrowAppointments.length === 0 ? (
              <div className="py-12 text-center text-neutral-500 bg-neutral-900/40 rounded-3xl border border-dashed border-neutral-800 p-6 space-y-2">
                <BellRing className="w-8 h-8 text-neutral-600 mx-auto" />
                <p className="text-sm font-semibold text-neutral-300">No hay citas registradas para mañana</p>
                <p className="text-xs text-neutral-500">Los clientes que agenden aparecerán aquí automáticamente.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {tomorrowAppointments.map((app) => (
                  <div
                    key={app.id}
                    className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 space-y-3 shadow-lg"
                  >
                    <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2.5">
                      <div className="font-extrabold text-amber-400 text-sm">
                        {app.start_time.slice(0, 5)} - {app.end_time.slice(0, 5)}
                      </div>
                      {app.whatsapp_notified ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[11px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          Avisado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-neutral-800 text-neutral-400 text-[11px]">
                          Pendiente de aviso
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="font-bold text-white text-sm">{app.client.full_name}</div>
                      <div className="text-neutral-400">{app.service.name} • {formatCOP(app.price)}</div>
                      <div className="text-neutral-400 truncate">{app.client.address_text}</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSendReminder(app)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm ${
                        app.whatsapp_notified
                          ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {app.whatsapp_notified ? 'Reenviar Recordatorio WhatsApp' : '📲 Enviar Recordatorio WhatsApp'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB: CALENDARIO MENSUAL DE PROYECCIÓN                             */}
        {/* ================================================================= */}
        {activeTab === 'calendario' && (
          <MonthlyCalendarView
            todayStr={todayStr}
            barberId={barberId}
            onSelectDateForRoute={(targetDate) => {
              setSelectedDate(targetDate);
              setActiveTab('ruta');
            }}
          />
        )}

        {/* ================================================================= */}
        {/* TAB 3: CLIENTES Y RECUPERACIÓN                                   */}
        {/* ================================================================= */}
        {activeTab === 'clientes' && (
          <div className="space-y-6">
            <div className="bg-neutral-900/80 border border-neutral-800 rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-400" />
                    Directorio de Clientes
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Historial de visitas, fidelización y reactivación de clientes inactivos
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setFilterNeedsRecovery(!filterNeedsRecovery)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                    filterNeedsRecovery
                      ? 'bg-amber-500 text-neutral-950 font-extrabold shadow-md shadow-amber-500/20'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {filterNeedsRecovery ? 'Mostrando: Para Recuperar' : 'Filtrar: 🔄 Para Recuperar'}
                </button>
              </div>

              {/* Search input */}
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Buscar por nombre o celular..."
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {isLoadingClients ? (
              <div className="py-12 text-center text-neutral-400 bg-neutral-900/40 rounded-3xl border border-neutral-800">
                <Navigation className="w-6 h-6 text-amber-400 animate-spin mx-auto mb-2" />
                <p className="text-xs">Cargando clientes...</p>
              </div>
            ) : displayedClients.length === 0 ? (
              <div className="py-12 text-center text-neutral-500 bg-neutral-900/40 rounded-3xl border border-dashed border-neutral-800 p-6 space-y-1">
                <Users className="w-8 h-8 text-neutral-600 mx-auto mb-2" />
                <p className="text-sm font-semibold text-neutral-300">No se encontraron clientes</p>
                <p className="text-xs text-neutral-500">Prueba ajustando los términos de búsqueda o el filtro.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {displayedClients.map((client) => (
                  <div
                    key={client.id}
                    className={`bg-neutral-900/90 border rounded-3xl p-5 space-y-4 shadow-lg ${
                      client.needsRecovery
                        ? 'border-amber-500/40 bg-amber-500/5'
                        : 'border-neutral-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-neutral-800/80 pb-3">
                      <div>
                        <div className="font-bold text-white text-sm">{client.full_name}</div>
                        <div className="text-neutral-400 font-mono text-xs">{client.phone}</div>
                        <div className="text-neutral-400 text-xs mt-1 truncate max-w-[260px]">
                          {client.address_text}
                        </div>
                      </div>

                      {client.needsRecovery && (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wider shrink-0">
                          Reactivar
                        </span>
                      )}
                    </div>

                    {/* Stats pills */}
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2 rounded-xl bg-neutral-950/80 border border-neutral-800/80">
                        <div className="text-neutral-500 text-[10px]">Visitas</div>
                        <div className="font-bold text-white">{client.total_visits}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-neutral-950/80 border border-neutral-800/80">
                        <div className="text-neutral-500 text-[10px]">No-Shows</div>
                        <div className={`font-bold ${client.no_shows > 0 ? 'text-rose-400' : 'text-neutral-300'}`}>
                          {client.no_shows}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-neutral-950/80 border border-neutral-800/80">
                        <div className="text-neutral-500 text-[10px]">Inactivo</div>
                        <div className="font-bold text-amber-400">
                          {client.daysSinceLastVisit !== null ? `${client.daysSinceLastVisit} d` : 'Nuevo'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSendRecovery(client)}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-sm"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Reactivar por WhatsApp
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 4: FINANZAS DEL MES                                           */}
        {/* ================================================================= */}
        {activeTab === 'finanzas' && (
          <div className="space-y-6">
            {/* Mobile-First Month Stepper & Selector */}
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-4 sm:p-5 shadow-xl space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-white">Reporte Financiero Mensual</h2>
                    <p className="text-xs text-neutral-400">Balance de ingresos vs. pérdidas por inasistencias</p>
                  </div>
                </div>

                {currentMonth !== getCurrentMonthString() && (
                  <button
                    type="button"
                    onClick={() => setCurrentMonth(getCurrentMonthString())}
                    className="text-[11px] font-bold text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-2.5 py-1.5 rounded-xl transition flex items-center gap-1.5 shrink-0 active:scale-95 cursor-pointer"
                    title="Volver al mes actual"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Mes Actual</span>
                  </button>
                )}
              </div>

              {/* Controles Táctiles Mobile-First (< Mes Año >) */}
              <div className="flex items-center justify-between gap-2 p-1.5 bg-neutral-950 border border-neutral-800 rounded-2xl">
                {/* Botón Mes Anterior */}
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition active:scale-95 flex items-center justify-center shrink-0 border border-neutral-800 cursor-pointer shadow-sm"
                  aria-label="Mes anterior"
                  title="Mes anterior"
                >
                  <ChevronLeft className="w-5 h-5 text-amber-400" />
                </button>

                {/* Display Central con Overlay Nativo Táctil */}
                <div className="relative flex-1 flex items-center justify-center py-2.5 px-3 rounded-xl bg-neutral-900/60 hover:bg-neutral-900 transition border border-neutral-800 hover:border-amber-500/50 group cursor-pointer overflow-hidden shadow-inner">
                  {/* Visual Label */}
                  <div className="flex items-center gap-2 select-none pointer-events-none">
                    <Calendar className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
                    <span className="text-sm sm:text-base font-black text-amber-400 tracking-wide capitalize">
                      {formatMonthYearSpanish(currentMonth)}
                    </span>
                    <span className="text-[10px] text-neutral-500 font-medium hidden sm:inline">(Tocar para cambiar)</span>
                  </div>

                  {/* Input Nativo Invisible cubriendo toda el área táctil */}
                  <input
                    type="month"
                    value={currentMonth}
                    onChange={(e) => {
                      if (e.target.value) setCurrentMonth(e.target.value);
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base"
                    title="Seleccionar mes"
                    aria-label="Seleccionar mes y año"
                  />
                </div>

                {/* Botón Mes Siguiente */}
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition active:scale-95 flex items-center justify-center shrink-0 border border-neutral-800 cursor-pointer shadow-sm"
                  aria-label="Mes siguiente"
                  title="Mes siguiente"
                >
                  <ChevronRight className="w-5 h-5 text-amber-400" />
                </button>
              </div>
            </div>

            {isLoadingFinances ? (
              <div className="py-12 text-center text-neutral-400 bg-neutral-900/40 rounded-3xl border border-neutral-800">
                <Navigation className="w-6 h-6 text-amber-400 animate-spin mx-auto mb-2" />
                <p className="text-xs">Calculando balance financiero...</p>
              </div>
            ) : financialReport ? (
              <div className="space-y-4">
                {/* Total Facturado Highlight */}
                <div className="p-4 sm:p-5 rounded-3xl bg-neutral-900/90 border border-neutral-800 shadow-xl flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                      Facturación Total del Mes
                    </span>
                    <div className="text-xs text-neutral-400 mt-0.5">
                      {financialReport.completedAppointmentsCount} servicios completados con éxito
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-amber-400">
                    {formatCOP(financialReport.totalRevenue)}
                  </div>
                </div>

                {/* Financial Summary Cards: Cash vs Digital vs Lost */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Dinero en Efectivo (Caja Física) */}
                  <div className="bg-neutral-900/90 border border-emerald-500/30 rounded-3xl p-5 shadow-xl space-y-2">
                    <div className="flex items-center justify-between text-neutral-400">
                      <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                        <Banknote className="w-4 h-4 text-emerald-400" />
                        Caja Física (Efectivo)
                      </span>
                    </div>
                    <div className="text-2xl font-black text-emerald-400">
                      {formatCOP(financialReport.cashRevenue)}
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      Dinero recibido en mano 💵
                    </p>
                  </div>

                  {/* Dinero Digital (Transferencias / Bancos) */}
                  <div className="bg-neutral-900/90 border border-blue-500/30 rounded-3xl p-5 shadow-xl space-y-2">
                    <div className="flex items-center justify-between text-neutral-400">
                      <span className="text-xs font-semibold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                        <Smartphone className="w-4 h-4 text-blue-400" />
                        Dinero Digital
                      </span>
                    </div>
                    <div className="text-2xl font-black text-blue-400">
                      {formatCOP(financialReport.transferRevenue)}
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      Nequi / Bancolombia / Transf. 📱
                    </p>
                  </div>

                  {/* Dinero Perdido por Inasistencias */}
                  <div className="bg-neutral-900/90 border border-rose-500/30 rounded-3xl p-5 shadow-xl space-y-2">
                    <div className="flex items-center justify-between text-neutral-400">
                      <span className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-rose-400" />
                        Inasistencias
                      </span>
                    </div>
                    <div className="text-2xl font-black text-rose-400">
                      {formatCOP(financialReport.totalLostMoney)}
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      {financialReport.lostAppointmentsCount} citas ({financialReport.lostHours} h perdidas)
                    </p>
                  </div>
                </div>

                {/* Desglose de Bancos / Billeteras Digitales */}
                {financialReport.bankBreakdown && financialReport.bankBreakdown.length > 0 && (
                  <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 shadow-xl space-y-3">
                    <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2.5">
                      <h4 className="text-xs font-bold text-white flex items-center gap-2">
                        <Smartphone className="w-3.5 h-3.5 text-blue-400" />
                        <span>Desglose por Cuentas / Billeteras Digitales</span>
                      </h4>
                      <span className="text-[11px] font-mono text-blue-400 font-bold">
                        {formatCOP(financialReport.transferRevenue)} total digital
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                      {financialReport.bankBreakdown.map((item) => (
                        <div
                          key={item.bankId}
                          className="p-3 rounded-2xl bg-neutral-950/80 border border-neutral-800 flex flex-col justify-between space-y-1"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-neutral-200 truncate pr-1">{item.bankLabel}</span>
                            <span className="text-[10px] text-neutral-500 font-mono shrink-0">
                              {item.count} {item.count === 1 ? 'pago' : 'pagos'}
                            </span>
                          </div>
                          <div className="text-sm sm:text-base font-black text-blue-400 font-mono">
                            {formatCOP(item.totalAmount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Services Ranking */}
                <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-6 shadow-xl space-y-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-neutral-800/80 pb-3">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    Servicios que Más Facturan
                  </h3>

                  {financialReport.serviceRanking.length === 0 ? (
                    <p className="text-xs text-neutral-500 text-center py-6">
                      Aún no hay servicios completados registrados este mes.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {financialReport.serviceRanking.map((s, idx) => (
                        <div
                          key={s.serviceName}
                          className="flex items-center justify-between p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800/80 text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-400 font-bold flex items-center justify-center text-xs">
                              #{idx + 1}
                            </span>
                            <div>
                              <div className="font-bold text-white text-sm">{s.serviceName}</div>
                              <div className="text-neutral-400 text-[11px]">{s.count} veces solicitado</div>
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="font-bold text-emerald-400 text-sm">
                              {formatCOP(s.totalAmount)}
                            </div>
                            <div className="text-neutral-500 text-[10px]">Facturado</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 5: AJUSTES / CONFIGURACIÓN DEL BARBERO                     */}
        {/* ================================================================= */}
        {activeTab === 'ajustes' && (
          <div className="space-y-6">
            {/* Header info */}
            <div className="bg-neutral-900/80 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                    <Settings className="w-5 h-5 text-amber-400" />
                    Ajustes Operativos & Servicios
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Personaliza los datos de tu negocio, horarios de atención y el catálogo de cortes y tarifas.
                  </p>
                </div>
              </div>

              {/* Enlace público personalizado para clientes */}
              <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">
                    Tu Enlace Público para Clientes
                  </span>
                  <code className="text-xs text-neutral-200 font-mono truncate block mt-0.5">
                    {barberSession?.slug
                      ? `${baseUrl}/agendar?b=${barberSession.slug}`
                      : `${baseUrl}/agendar`}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const publicLink = barberSession?.slug
                      ? `${baseUrl}/agendar?b=${barberSession.slug}`
                      : `${baseUrl}/agendar`;
                    navigator.clipboard?.writeText(publicLink);
                    showToast('Enlace Copiado', 'Compártelo por WhatsApp o Instagram con tus clientes.');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs flex items-center justify-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Copiar Enlace para Clientes</span>
                </button>
              </div>
            </div>

            {/* SECCIÓN 0: TEMA VISUAL (MODO OSCURO / MODO CLARO PARA LUZ SOLAR) */}
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-neutral-800/80 pb-3">
                <div className="flex items-center gap-2">
                  {theme === 'dark' ? (
                    <Moon className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-500" />
                  )}
                  <h3 className="text-sm font-bold text-white">Tema Visual de la Aplicación</h3>
                </div>
                <span className="text-[11px] font-semibold text-neutral-400">
                  {theme === 'dark' ? '🌙 Modo Oscuro Activo' : '☀️ Modo Claro Activo'}
                </span>
              </div>

              <p className="text-xs text-neutral-400">
                Selecciona la apariencia adecuada según tu entorno de trabajo. El modo claro está optimizado para ver la pantalla sin reflejos bajo el sol en las calles de Montería.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Opción 1: Modo Oscuro */}
                <button
                  type="button"
                  onClick={() => handleToggleTheme('dark')}
                  className={`p-4 rounded-2xl border text-left transition flex items-start gap-3 cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-neutral-950 border-amber-500 shadow-lg shadow-amber-500/10 ring-1 ring-amber-500'
                      : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700 opacity-70'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0 text-amber-400">
                    <Moon className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white block">Modo Oscuro (Predeterminado)</span>
                      {theme === 'dark' && (
                        <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
                      Fondo negro carbón. Ideal para interiores, baja fatiga visual y ahorro de batería en moto.
                    </p>
                  </div>
                </button>

                {/* Opción 2: Modo Claro */}
                <button
                  type="button"
                  onClick={() => handleToggleTheme('light')}
                  className={`p-4 rounded-2xl border text-left transition flex items-start gap-3 cursor-pointer ${
                    theme === 'light'
                      ? 'bg-neutral-950 border-amber-500 shadow-lg shadow-amber-500/10 ring-1 ring-amber-500'
                      : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700 opacity-70'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 text-amber-500">
                    <Sun className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white block">Modo Claro (Luz Solar en Calle)</span>
                      {theme === 'light' && (
                        <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
                      Fondo blanco de alto contraste. Elimina reflejos molestos al trabajar al aire libre bajo el sol.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* SECCIÓN 1: DATOS DEL NEGOCIO Y HORARIOS */}
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
              <div className="flex items-center justify-between border-b border-neutral-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white">Configuración del Negocio & Horarios</h3>
                </div>
                {configSuccessMsg && (
                  <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full animate-fadeIn">
                    {configSuccessMsg}
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveConfig} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Nombre del Barbero */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Nombre del Barbero
                    </label>
                    <input
                      type="text"
                      value={configForm.barber_name || ''}
                      onChange={(e) => setConfigForm({ ...configForm, barber_name: e.target.value })}
                      placeholder="Ej. Juan Pérez"
                      className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>

                  {/* Nombre del Negocio */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Nombre del Negocio / Marca
                    </label>
                    <input
                      type="text"
                      value={configForm.business_name || ''}
                      onChange={(e) => setConfigForm({ ...configForm, business_name: e.target.value })}
                      placeholder={`Ej. ${APP_NAME} VIP`}
                      className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>

                  {/* Logo del Negocio / Barbería (Marca Blanca) */}
                  <div className="sm:col-span-2 p-4 rounded-2xl bg-neutral-950/70 border border-neutral-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-bold text-white">
                          Logo del Negocio / Barbería (Marca Blanca)
                        </label>
                        <p className="text-[11px] text-neutral-400">
                          Sube una imagen (se optimiza a 256×256px) o pega una URL para mostrar tu logo en toda la app.
                        </p>
                      </div>
                      <BrandLogo
                        logoUrl={configForm.logo_url}
                        businessName={configForm.business_name || APP_NAME}
                        size="xl"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <label className="px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 text-xs font-bold cursor-pointer transition flex items-center justify-center gap-1.5 shrink-0">
                        <span>Subir Imagen</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              const img = new Image();
                              img.onload = () => {
                                const maxDim = 256;
                                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                                const canvas = document.createElement('canvas');
                                canvas.width = Math.max(1, Math.round(img.width * scale));
                                canvas.height = Math.max(1, Math.round(img.height * scale));
                                const ctx = canvas.getContext('2d');
                                if (!ctx) return;
                                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                                let dataUrl = canvas.toDataURL('image/webp', 0.85);
                                if (!dataUrl.startsWith('data:image/webp')) {
                                  dataUrl = canvas.toDataURL('image/png');
                                }
                                setConfigForm((prev) => ({ ...prev, logo_url: dataUrl }));
                              };
                              img.src = String(reader.result);
                            };
                            reader.readAsDataURL(file);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      <input
                        type="url"
                        value={configForm.logo_url?.startsWith('data:') ? '' : configForm.logo_url || ''}
                        onChange={(e) => setConfigForm({ ...configForm, logo_url: e.target.value || null })}
                        placeholder={
                          configForm.logo_url?.startsWith('data:')
                            ? 'Imagen subida desde tu dispositivo ✓ (pega URL para reemplazar)'
                            : 'https://tu-sitio.com/logo.png'
                        }
                        className="flex-1 px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                      />

                      {configForm.logo_url && (
                        <button
                          type="button"
                          onClick={() => setConfigForm({ ...configForm, logo_url: null })}
                          className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold transition shrink-0 cursor-pointer"
                        >
                          Restaurar Ícono
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Teléfono / WhatsApp */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      WhatsApp / Celular de Contacto
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={configForm.phone || ''}
                      onChange={(e) => setConfigForm({ ...configForm, phone: e.target.value })}
                      placeholder="Ej. 3001234567"
                      className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>

                  {/* Horario Inicio */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400" />
                      Hora de Inicio de Jornada
                    </label>
                    <input
                      type="time"
                      value={configForm.work_start_time ? configForm.work_start_time.slice(0, 5) : '08:00'}
                      onChange={(e) => setConfigForm({ ...configForm, work_start_time: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>

                  {/* Horario Fin */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400" />
                      Hora de Fin de Jornada
                    </label>
                    <input
                      type="time"
                      value={configForm.work_end_time ? configForm.work_end_time.slice(0, 5) : '19:00'}
                      onChange={(e) => setConfigForm({ ...configForm, work_end_time: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>

                  {/* Modalidad de Operación (Domicilio / Local / Híbrido) */}
                  <div className="sm:col-span-2 space-y-2 pt-1">
                    <label className="block text-xs font-semibold text-neutral-300">
                      Modalidad de Operación
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        {
                          id: 'domicilio' as const,
                          icon: '🛵',
                          title: 'Solo Domicilio',
                          desc: 'Todo el agendamiento pide dirección y ruta OSRM',
                        },
                        {
                          id: 'local' as const,
                          icon: '💈',
                          title: 'Solo Local Fijo',
                          desc: 'Sin mapa para el cliente; atiende en tu sede',
                        },
                        {
                          id: 'hibrido' as const,
                          icon: '🔀',
                          title: 'Híbrido (Ambos)',
                          desc: 'El cliente elige Domicilio o Local al agendar',
                        },
                      ].map((opt) => {
                        const activeMode = configForm.operation_mode || 'domicilio';
                        const isSelected = activeMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setConfigForm({ ...configForm, operation_mode: opt.id })}
                            className={`p-3 rounded-2xl border text-left transition flex flex-col gap-1 cursor-pointer ${
                              isSelected
                                ? 'bg-amber-500/15 border-amber-500 ring-1 ring-amber-500'
                                : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-base">{opt.icon}</span>
                              {isSelected && <span className="w-2 h-2 rounded-full bg-amber-400" />}
                            </div>
                            <span className={`text-xs font-bold ${isSelected ? 'text-amber-400' : 'text-white'}`}>
                              {opt.title}
                            </span>
                            <span className="text-[11px] text-neutral-400 leading-snug">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Colchón de tiempo entre citas */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      Tiempo de Colchón / Preparación entre citas (minutos)
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        min="0"
                        max="60"
                        step="5"
                        value={configForm.buffer_minutes ?? 15}
                        onChange={(e) => setConfigForm({ ...configForm, buffer_minutes: parseInt(e.target.value) || 0 })}
                        className="w-32 px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                        required
                      />
                      <span className="text-xs text-neutral-500">
                        Minutos adicionales que se suman al traslado OSRM para guardar margen de descanso y tráfico.
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={isSavingConfig}
                    className="py-2.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs flex items-center gap-2 transition shadow-lg shadow-amber-500/20 disabled:opacity-50"
                  >
                    {isSavingConfig ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
                        <span>Guardando Ajustes...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Guardar Cambios de Operación</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* SECCIÓN 2: PUNTO DE PARTIDA / BASE DE OPERACIONES (OSRM) */}
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white">Punto de Partida / Base de Operaciones</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono font-semibold">
                    Cálculo OSRM
                  </span>
                </div>
                {baseLocationSuccess && (
                  <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full animate-fadeIn">
                    {baseLocationSuccess}
                  </span>
                )}
              </div>

              <p className="text-xs text-neutral-400 leading-relaxed">
                Esta es la ubicación geográfica exacta de tu taller o casa de salida en Montería. OSRM calculará el tiempo de viaje en moto hacia la primera cita de la mañana tomando este punto como origen.
              </p>

              <div className="space-y-4">
                {/* Nombre de Referencia de la Base (Descriptivo / Auto-rellenable) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-neutral-300">
                      Dirección Base Detectada (o Nombre de Referencia)
                    </label>
                    <span className="text-[10px] text-amber-400 font-medium flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      Auto-detectada vía Nominatim
                    </span>
                  </div>
                  <input
                    type="text"
                    value={configForm.base_address || ''}
                    onChange={(e) => setConfigForm({ ...configForm, base_address: e.target.value })}
                    placeholder="Ej. Calle 41 # 15-20, Centro, Montería (o Casa Principal)"
                    className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                  />
                  <p className="text-[11px] text-neutral-500 mt-1">
                    Se rellena automáticamente al mover el pin en el mapa vía Nominatim. Puedes editarla o ponerle un apodo personal.
                  </p>
                </div>

                {/* Nota aclaratoria */}
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-2.5 text-xs text-amber-200/90 leading-relaxed">
                  <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-amber-300">
                      Mueve el pin en el mapa o usa tu GPS para fijar la ubicación exacta de salida.
                    </span>
                    <p className="text-[11px] text-amber-200/70 mt-0.5">
                      Las coordenadas mostradas abajo se sincronizan en tiempo real al mover el marcador de la tijera o al pulsar el botón de GPS.
                    </p>
                  </div>
                </div>

                {/* Coordenadas en Vivo del Mapa */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-neutral-950 border border-neutral-800 text-xs">
                  <div className="flex items-center gap-2 text-neutral-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span className="font-semibold text-white">Coordenadas Reales de Salida (OSRM):</span>
                  </div>
                  <div className="font-mono text-xs text-amber-400 font-bold bg-neutral-900 px-3 py-1.5 rounded-xl border border-neutral-800 shadow-sm flex items-center gap-2">
                    <span>Lat: {configForm.base_lat?.toFixed(5) || '8.75090'}</span>
                    <span className="text-neutral-600">|</span>
                    <span>Lng: {configForm.base_lng?.toFixed(5) || '-75.88140'}</span>
                  </div>
                </div>

                {/* Mini Mapa Interactivo de Leaflet con Pin ✂️ */}
                <div className="space-y-1.5">
                  <div className="rounded-2xl overflow-hidden border border-neutral-800 shadow-inner">
                    <DynamicLocationPicker
                      key={`base-map-${activeTab}`}
                      initialLat={configForm.base_lat ?? 8.7509}
                      initialLng={configForm.base_lng ?? -75.8814}
                      label="Punto Base de Salida (Montería)"
                      currentAddress={configForm.base_address}
                      onChange={(newLat, newLng) => {
                        const roundedLat = Number(newLat.toFixed(6));
                        const roundedLng = Number(newLng.toFixed(6));
                        setConfigForm((prev) => ({
                          ...prev,
                          base_lat: roundedLat,
                          base_lng: roundedLng,
                        }));
                      }}
                      onAddressResolved={(resolvedAddr) => {
                        setConfigForm((prev) => ({
                          ...prev,
                          base_address: resolvedAddr,
                        }));
                      }}
                      className="h-64 sm:h-72 w-full"
                    />
                  </div>
                </div>

                {/* Botón Guardar Ubicación Base con Feedback Inconfundible */}
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={isSavingBaseLocation}
                    onClick={handleSaveBaseLocation}
                    className={`py-3 px-6 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 transition-all duration-300 shadow-xl disabled:opacity-50 ${
                      baseLocationSaved
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30 ring-2 ring-emerald-400/50 scale-[1.02]'
                        : 'bg-amber-500 hover:bg-amber-400 text-neutral-950 shadow-amber-500/20'
                    }`}
                  >
                    {isSavingBaseLocation ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        <span>Guardando Ubicación...</span>
                      </>
                    ) : baseLocationSaved ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-white animate-bounce" />
                        <span className="font-black tracking-wide">¡Guardado con éxito! ✓</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Guardar Ubicación Base</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* SECCIÓN 3: CATÁLOGO DE SERVICIOS */}
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800/80 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Scissors className="w-4 h-4 text-amber-400" />
                    Catálogo de Servicios & Tarifas
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Activa, edita o añade nuevos servicios disponibles para los clientes en la pantalla de agendamiento.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenNewServiceModal}
                  className="inline-flex items-center justify-center gap-2 py-2 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold transition shadow-md shadow-amber-500/10"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nuevo Servicio</span>
                </button>
              </div>

              {isLoadingServices ? (
                <div className="py-12 text-center text-neutral-400 bg-neutral-950/40 rounded-2xl border border-neutral-800">
                  <Navigation className="w-6 h-6 text-amber-400 animate-spin mx-auto mb-2" />
                  <p className="text-xs">Cargando catálogo de servicios...</p>
                </div>
              ) : allServices.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 bg-neutral-950/40 rounded-2xl border border-dashed border-neutral-800 p-6 space-y-2">
                  <Scissors className="w-8 h-8 text-neutral-600 mx-auto" />
                  <p className="text-sm font-semibold text-neutral-300">No hay servicios registrados</p>
                  <p className="text-xs text-neutral-500">Crea el primer servicio para que tus clientes puedan agendar.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {allServices.map((service) => (
                    <div
                      key={service.id}
                      className={`p-4 rounded-2xl border transition space-y-3 ${
                        service.active
                          ? 'bg-neutral-950/90 border-neutral-800 hover:border-neutral-700'
                          : 'bg-neutral-950/40 border-neutral-800/50 opacity-60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-white text-sm">{service.name}</h4>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                service.active
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                  : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                              }`}
                            >
                              {service.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                          {service.description && (
                            <p className="text-xs text-neutral-400 mt-1 line-clamp-2">
                              {service.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-neutral-900 text-xs">
                        <div className="flex items-center gap-3">
                          <span className="flex items-center gap-1 text-neutral-400">
                            <Clock className="w-3.5 h-3.5 text-neutral-500" />
                            {service.duration_minutes} min
                          </span>
                          <span className="font-bold text-amber-400 text-sm">
                            {formatCOP(service.price)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleService(service)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                              service.active
                                ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                                : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400'
                            }`}
                            title={service.active ? 'Desactivar servicio' : 'Activar servicio'}
                          >
                            {service.active ? 'Pausar' : 'Activar'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditServiceModal(service)}
                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition"
                            title="Editar servicio"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteServiceClick(service)}
                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-rose-950/60 text-neutral-400 hover:text-rose-400 border border-transparent hover:border-rose-500/30 transition"
                            title="Eliminar servicio"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* SECCIÓN 4: CUENTAS Y MÉTODOS DE TRANSFERENCIA */}
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-400" />
                  <h3 className="text-sm font-bold text-white">Cuentas y Métodos de Transferencia</h3>
                </div>
                {banksSuccessMsg && (
                  <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full animate-fadeIn">
                    {banksSuccessMsg}
                  </span>
                )}
              </div>

              <p className="text-xs text-neutral-400 leading-relaxed">
                Activa o desactiva las entidades bancarias y billeteras digitales donde recibes pagos. Las cuentas activas se mostrarán automáticamente en el selector del modal de cobro.
              </p>

              {/* Lista de Bancos Configurados */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {banksList.map((bank) => (
                  <div
                    key={bank.id}
                    className={`p-3 rounded-2xl border flex items-center justify-between transition-all ${
                      bank.active
                        ? 'bg-neutral-950/80 border-blue-500/30'
                        : 'bg-neutral-950/40 border-neutral-800 opacity-60'
                    }`}
                  >
                    {editingBank?.id === bank.id ? (
                      <div className="flex-1 flex items-center gap-2 animate-fadeIn">
                        <input
                          type="text"
                          value={editingBank.label}
                          onChange={(e) => setEditingBank({ ...editingBank, label: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEditBank();
                            } else if (e.key === 'Escape') {
                              handleCancelEditBank();
                            }
                          }}
                          placeholder="Nombre del banco"
                          className="flex-1 px-3 py-1.5 bg-neutral-900 border border-blue-500 rounded-xl text-xs text-white focus:outline-none font-semibold"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={handleSaveEditBank}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 transition shadow-sm shrink-0"
                          title="Guardar nombre"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Listo</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelEditBank}
                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition shrink-0"
                          title="Cancelar"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                              bank.active
                                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                : 'bg-neutral-800 text-neutral-500'
                            }`}
                          >
                            {bank.label.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-white block truncate">{bank.label}</span>
                            <span className="text-[10px] text-neutral-400">
                              {bank.active ? 'Habilitado en cobro' : 'Inactivo'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* Toggle Activo/Inactivo */}
                          <button
                            type="button"
                            onClick={() => handleToggleBank(bank.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 ${
                              bank.active
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-neutral-800 text-neutral-400 hover:text-white'
                            }`}
                          >
                            {bank.active ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Activo</span>
                              </>
                            ) : (
                              <span>Inactivo</span>
                            )}
                          </button>

                          {/* Botón Editar Nombre (ubicado a la derecha, junto a Eliminar) */}
                          <button
                            type="button"
                            onClick={() => handleStartEditBank(bank)}
                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition"
                            title="Editar nombre del banco"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {/* Botón Eliminar Banco */}
                          {banksList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBank(bank.id)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                              title="Eliminar banco"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>

              {/* Formulario para Añadir Nuevo Banco */}
              <div className="p-3.5 rounded-2xl bg-neutral-950/90 border border-neutral-800/80 space-y-3">
                <label className="text-[11px] font-semibold text-neutral-300 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-blue-400" />
                  <span>Añadir otra entidad bancaria o billetera digital</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newBankName}
                    onChange={(e) => setNewBankName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomBank();
                      }
                    }}
                    placeholder="Ej. Banco de Bogotá, Dale, Lulo Bank..."
                    className="flex-1 px-3.5 py-2.5 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-blue-500 transition"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomBank}
                    className="py-2.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 transition shrink-0 shadow-lg shadow-blue-600/20"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Añadir</span>
                  </button>
                </div>
              </div>

              {/* Botón Guardar Cuentas */}
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  disabled={isSavingBanks}
                  onClick={handleSaveBanks}
                  className="py-2.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs flex items-center gap-2 transition shadow-lg shadow-amber-500/20 disabled:opacity-50"
                >
                  {isSavingBanks ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Guardar Cuentas de Transferencia</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* SECCIÓN 5: SEGURIDAD & SESIÓN */}
            <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
              <div className="flex items-center gap-2 border-b border-neutral-800/80 pb-3">
                <ShieldCheck className="w-4 h-4 text-rose-400" />
                <h3 className="text-sm font-bold text-white">Seguridad y Sesión del Administrador</h3>
              </div>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Tu sesión como barbero administrador está protegida mediante cookies seguras y Supabase Auth. Si terminaste tu jornada o te encuentras en un dispositivo compartido, cierra tu sesión aquí para evitar accesos no autorizados.
              </p>
              <div className="pt-2 flex justify-start">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="py-2.5 px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 font-bold text-xs flex items-center gap-2 transition shadow-md hover:scale-[1.01]"
                >
                  <LogOut className="w-4 h-4 text-rose-400" />
                  <span>Cerrar Sesión del Barbero</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modal de Registro de Servicio Espontáneo / Walk-in */}
      <WalkInModal
        isOpen={isWalkInModalOpen}
        onClose={() => setIsWalkInModalOpen(false)}
        services={allServices}
        availableBanks={availableBanks}
        operationMode={barberConfig?.operation_mode || 'domicilio'}
        barberConfig={barberConfig}
        barberId={barberId}
        onSuccess={handleWalkInSuccess}
      />

      {/* Modal de Registro de Servicio Familiar In Situ */}
      <FamilyServiceModal
        isOpen={Boolean(familyModalAppointment)}
        onClose={() => setFamilyModalAppointment(null)}
        parentAppointment={familyModalAppointment}
        services={allServices}
        availableBanks={availableBanks}
        onSuccess={handleFamilyServiceSuccess}
      />

      {/* Modal de Cierre de Servicio y Registro de Pago */}
      {closureModal.isOpen && closureModal.appointment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="max-w-xs sm:max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 animate-scaleUp max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="text-center space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                {closureModal.unifiedAppointments && closureModal.unifiedAppointments.length > 0
                  ? `Finalizar Visita & Cuenta Unificada (${1 + closureModal.unifiedAppointments.length} servicios)`
                  : 'Finalizar Servicio & Registrar Cobro'}
              </span>
              <h3 className="text-base sm:text-lg font-black text-white">
                {closureModal.appointment.client.full_name}
              </h3>
              <p className="text-xs text-neutral-400">
                {closureModal.unifiedAppointments && closureModal.unifiedAppointments.length > 0
                  ? `${closureModal.appointment.service.name} + ${closureModal.unifiedAppointments.length} familiar(es)`
                  : closureModal.appointment.service.name}
              </p>
            </div>

            {/* Total Price Card */}
            <div className="p-3.5 rounded-2xl bg-neutral-950/90 border border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-neutral-500 text-[11px]">
                    {closureModal.unifiedAppointments && closureModal.unifiedAppointments.length > 0
                      ? 'Total Parada (Cuenta Unificada)'
                      : 'Total a Cobrar'}
                  </span>
                  <div className="text-xs text-neutral-300 font-medium">
                    {closureModal.unifiedAppointments && closureModal.unifiedAppointments.length > 0
                      ? 'Titular + Servicios Adicionales'
                      : 'Tarifa del servicio'}
                  </div>
                </div>
                <div className="text-xl sm:text-2xl font-black text-emerald-400">
                  {formatCOP(closureModal.totalAmount || closureModal.appointment.price)}
                </div>
              </div>

              {/* Si hay familiares unificados, mostramos el desglose rápido */}
              {closureModal.unifiedAppointments && closureModal.unifiedAppointments.length > 0 && (
                <div className="pt-2 border-t border-neutral-800/80 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-neutral-300">
                    <span className="truncate pr-2 font-medium">
                      👤 {closureModal.appointment.client.full_name} ({closureModal.appointment.service.name})
                    </span>
                    <span className="font-mono text-neutral-400 shrink-0">
                      {formatCOP(closureModal.appointment.price)}
                    </span>
                  </div>
                  {closureModal.unifiedAppointments.map((uApp) => (
                    <div key={uApp.id} className="flex items-center justify-between text-[11px] text-amber-300/90">
                      <span className="truncate pr-2">
                        👥 {uApp.client.full_name} ({uApp.service.name})
                      </span>
                      <span className="font-mono text-amber-400/90 shrink-0">
                        {formatCOP(uApp.price)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payment Method Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-neutral-300">
                Selecciona el Método de Pago:
              </label>

              <div className="grid grid-cols-3 gap-2">
                {/* 1. Efectivo */}
                <button
                  type="button"
                  onClick={() => {
                    const total = Number(closureModal.totalAmount || closureModal.appointment?.price || 0);
                    setClosureModal((prev) => ({
                      ...prev,
                      paymentMethod: 'efectivo',
                      cashAmount: total,
                      error: null,
                    }));
                  }}
                  className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1.5 ${
                    closureModal.paymentMethod === 'efectivo'
                      ? 'bg-amber-500 border-amber-500 text-neutral-950 font-bold shadow-lg shadow-amber-500/20'
                      : 'bg-neutral-950/80 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <Banknote className="w-5 h-5" />
                  <span className="text-[11px] font-bold">Efectivo</span>
                </button>

                {/* 2. Transferencia */}
                <button
                  type="button"
                  onClick={() => {
                    const total = Number(closureModal.totalAmount || closureModal.appointment?.price || 0);
                    setClosureModal((prev) => {
                      const currentTransfers = prev.transfers.length > 0
                        ? prev.transfers
                        : [{ id: `tr-${Date.now()}-1`, bank: 'nequi' as BankEntity, amount: total }];
                      const updated = currentTransfers.length === 1
                        ? [{ ...currentTransfers[0], amount: total }]
                        : currentTransfers;
                      return {
                        ...prev,
                        paymentMethod: 'transferencia',
                        cashAmount: 0,
                        transfers: updated,
                        error: null,
                      };
                    });
                  }}
                  className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1.5 ${
                    closureModal.paymentMethod === 'transferencia'
                      ? 'bg-blue-500 border-blue-500 text-white font-bold shadow-lg shadow-blue-500/20'
                      : 'bg-neutral-950/80 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <Smartphone className="w-5 h-5" />
                  <span className="text-[11px] font-bold">Transferencia</span>
                </button>

                {/* 3. Pago Mixto */}
                <button
                  type="button"
                  onClick={() => {
                    const total = Number(closureModal.totalAmount || closureModal.appointment?.price || 0);
                    const half = Math.floor(total / 2);
                    const transferHalf = total - half;
                    setClosureModal((prev) => {
                      const currentTransfers = prev.transfers.length > 0
                        ? prev.transfers
                        : [{ id: `tr-${Date.now()}-1`, bank: 'nequi' as BankEntity, amount: transferHalf }];
                      const updated = currentTransfers.length === 1
                        ? [{ ...currentTransfers[0], amount: transferHalf }]
                        : currentTransfers;
                      return {
                        ...prev,
                        paymentMethod: 'mixto',
                        cashAmount: half,
                        transfers: updated,
                        error: null,
                      };
                    });
                  }}
                  className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1.5 ${
                    closureModal.paymentMethod === 'mixto'
                      ? 'bg-purple-500 border-purple-500 text-white font-bold shadow-lg shadow-purple-500/20'
                      : 'bg-neutral-950/80 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <Shuffle className="w-5 h-5" />
                  <span className="text-[11px] font-bold">Mixto</span>
                </button>
              </div>
            </div>

            {/* Panel de Efectivo Puro */}
            {closureModal.paymentMethod === 'efectivo' && (
              <div className="p-3.5 rounded-2xl bg-neutral-950/90 border border-neutral-800 flex items-center gap-3 animate-fadeIn">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-xs font-bold text-white block">Cobro 100% en Efectivo</span>
                  <span className="text-[11px] text-neutral-400">
                    Recibe {formatCOP(closureModal.totalAmount || closureModal.appointment.price)} en mano. No requiere cuentas bancarias.
                  </span>
                </div>
              </div>
            )}

            {/* Panel de Transferencias y Mixto */}
            {closureModal.paymentMethod !== 'efectivo' && (
              <div className="p-3.5 rounded-2xl bg-neutral-950/90 border border-neutral-800 space-y-3 animate-fadeIn">
                {/* Input de Efectivo si es método Mixto */}
                {closureModal.paymentMethod === 'mixto' && (
                  <div className="space-y-1.5 pb-3 border-b border-neutral-800/80">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-neutral-300 flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-amber-400" />
                        Efectivo en Mano (COP)
                      </label>
                      <span className="text-[10px] font-mono text-amber-400/90">
                        {formatCOP(closureModal.cashAmount)}
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-xs font-mono">$</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        min={0}
                        value={closureModal.cashAmount || ''}
                        placeholder="0"
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setClosureModal((prev) => ({
                            ...prev,
                            cashAmount: val,
                            error: null,
                          }));
                        }}
                        className="w-full pl-7 pr-3 py-2 bg-neutral-900 border border-neutral-700 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
                      />
                    </div>
                  </div>
                )}

                {/* Desglose de Transferencias Bancarias (Hasta 3 cuentas) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-neutral-300 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-blue-400" />
                      <span>Cuentas de Transferencia</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-neutral-800 text-neutral-400 font-mono">
                        {closureModal.transfers.length}/3
                      </span>
                    </label>

                    {closureModal.transfers.length < 3 && (
                      <button
                        type="button"
                        onClick={handleAddTransferRow}
                        className="text-[11px] font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition px-2 py-1 rounded-lg bg-blue-500/10 border border-blue-500/20 hover:bg-blue-500/20"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Agregar Transferencia</span>
                      </button>
                    )}
                  </div>

                  {/* Filas dinámicas */}
                  <div className="space-y-2">
                    {closureModal.transfers.map((item, idx) => {
                      const total = Number(closureModal.totalAmount || closureModal.appointment?.price || 0);
                      const currentCash = closureModal.paymentMethod === 'mixto' ? Number(closureModal.cashAmount) || 0 : 0;
                      const otherTransfers = closureModal.transfers
                        .filter((t) => t.id !== item.id)
                        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
                      const neededForThis = Math.max(0, total - (currentCash + otherTransfers));

                      return (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 space-y-1.5"
                        >
                          <div className="flex items-center gap-2">
                            {/* Selector de Banco Dinámico */}
                            <div className="w-36 shrink-0">
                              <select
                                value={item.bank}
                                onChange={(e) =>
                                  handleUpdateTransferRow(item.id, { bank: e.target.value as BankEntity })
                                }
                                className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500 font-semibold cursor-pointer"
                              >
                                {availableBanks.map((b) => (
                                  <option key={b.id} value={b.id} className="bg-neutral-900 text-white">
                                    {b.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Monto de la cuenta */}
                            <div className="relative flex-1">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-500 text-xs font-mono">$</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                min={0}
                                value={item.amount || ''}
                                placeholder="0"
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  handleUpdateTransferRow(item.id, { amount: val });
                                }}
                                className="w-full pl-6 pr-2 py-2 bg-neutral-950 border border-neutral-700 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                              />
                            </div>

                            {/* Botón Eliminar Fila (si hay más de 1 fila) */}
                            {closureModal.transfers.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveTransferRow(item.id)}
                                title="Quitar cuenta"
                                className="p-2 text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {/* Atajo: Autocompletar faltante */}
                          {neededForThis > 0 && item.amount !== neededForThis && (
                            <div className="flex justify-end pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleFillTransferRemaining(item.id)}
                                className="text-[10px] text-blue-400 hover:text-blue-300 hover:underline font-medium flex items-center gap-1"
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>Llenar saldo restante ({formatCOP(neededForThis)})</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Badge de Balance y Validación en Tiempo Real */}
                {(() => {
                  const total = Number(closureModal.totalAmount || closureModal.appointment.price || 0);
                  const cash = closureModal.paymentMethod === 'transferencia' ? 0 : Number(closureModal.cashAmount) || 0;
                  const sumTransfers = closureModal.transfers.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
                  const currentSum = cash + sumTransfers;
                  const diff = total - currentSum;
                  const isExact = diff === 0;

                  return (
                    <div
                      className={`p-2.5 rounded-xl border text-xs space-y-1.5 transition-all ${
                        isExact
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-neutral-300">
                        {closureModal.paymentMethod === 'mixto' ? (
                          <span className="truncate pr-1">
                            Efectivo: <b className="text-white">{formatCOP(cash)}</b> + Transf ({closureModal.transfers.length}):{' '}
                            <b className="text-white">{formatCOP(sumTransfers)}</b>
                          </span>
                        ) : (
                          <span>
                            Transferencias ({closureModal.transfers.length} cuenta{closureModal.transfers.length > 1 ? 's' : ''}):{' '}
                            <b className="text-white">{formatCOP(sumTransfers)}</b>
                          </span>
                        )}
                        <span className="font-bold text-white shrink-0">Total: {formatCOP(currentSum)}</span>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-neutral-800/60 font-semibold text-xs">
                        <span className="flex items-center gap-1">
                          {isExact ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Cuadre exacto</span>
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                              <span>Descuadre en cobro</span>
                            </>
                          )}
                        </span>
                        <span className="font-mono">
                          {isExact ? (
                            '✓ Total exacto'
                          ) : diff > 0 ? (
                            `Faltan ${formatCOP(diff)}`
                          ) : (
                            `Excede por ${formatCOP(Math.abs(diff))}`
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Error Message */}
            {closureModal.error && (
              <p className="text-xs text-rose-400 text-center">{closureModal.error}</p>
            )}

            {/* Actions */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={closeClosureModal}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 transition"
              >
                Volver
              </button>

              {(() => {
                const total = Number(closureModal.totalAmount || closureModal.appointment.price || 0);
                const cash = closureModal.paymentMethod === 'transferencia' ? 0 : Number(closureModal.cashAmount) || 0;
                const sumTransfers = closureModal.paymentMethod === 'efectivo'
                  ? 0
                  : closureModal.transfers.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
                const isExact = (cash + sumTransfers) === total;
                const isDisabled =
                  Boolean(actionLoadingId) ||
                  (closureModal.paymentMethod !== 'efectivo' && !isExact);

                return (
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={handleConfirmServiceClosure}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-emerald-600/20 disabled:opacity-40 disabled:pointer-events-none"
                  >
                    {actionLoadingId ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirmar Cobro</span>
                      </>
                    )}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Custom Stylized Confirmation Modal (No native alert/confirm) */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="max-w-xs sm:max-w-sm w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-scaleUp">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto shadow-md">
              <AlertTriangle className="w-6 h-6 text-amber-400" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="text-base font-bold text-white tracking-tight">
                {confirmModal.title}
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                {confirmModal.message}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={closeConfirmModal}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold text-white transition shadow-md ${
                  confirmModal.variant === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/20'
                    : 'bg-amber-500 hover:bg-amber-400 text-neutral-950 shadow-amber-500/20'
                }`}
              >
                {confirmModal.confirmText || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal para Crear / Editar Servicio */}
      {serviceModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="max-w-sm sm:max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2">
                <Scissors className="w-4 h-4 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  {serviceModal.isEditing ? 'Editar Servicio' : 'Nuevo Servicio'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setServiceModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-neutral-500 hover:text-white transition p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveServiceModal} className="space-y-3.5">
              {/* Nombre */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Nombre del Servicio *
                </label>
                <input
                  type="text"
                  value={serviceModal.name}
                  onChange={(e) => setServiceModal((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Ej. Corte Clásico + Barba"
                  className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                  required
                />
              </div>

              {/* Descripción */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Descripción (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={serviceModal.description}
                  onChange={(e) => setServiceModal((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Incluye lavado, perfilado con navaja y toalla caliente..."
                  className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition resize-none"
                />
              </div>

              {/* Duración y Precio */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Duración (minutos) *
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    min="5"
                    step="5"
                    value={serviceModal.duration_minutes}
                    onChange={(e) =>
                      setServiceModal((prev) => ({
                        ...prev,
                        duration_minutes: parseInt(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-300 mb-1">
                    Precio (COP) *
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    min="0"
                    step="1000"
                    value={serviceModal.price}
                    onChange={(e) =>
                      setServiceModal((prev) => ({
                        ...prev,
                        price: parseInt(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-amber-500 transition"
                    required
                  />
                </div>
              </div>

              {/* Estado Activo */}
              <div className="flex items-center gap-2.5 pt-1">
                <input
                  type="checkbox"
                  id="serviceActiveCheck"
                  checked={serviceModal.active}
                  onChange={(e) => setServiceModal((prev) => ({ ...prev, active: e.target.checked }))}
                  className="w-4 h-4 rounded border-neutral-800 bg-neutral-950 text-amber-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                />
                <label htmlFor="serviceActiveCheck" className="text-xs text-neutral-300 cursor-pointer select-none">
                  Activo para que los clientes puedan agendarlo en línea
                </label>
              </div>

              {serviceModal.error && (
                <p className="text-xs text-rose-400 text-center">{serviceModal.error}</p>
              )}

              {/* Botones */}
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setServiceModal((prev) => ({ ...prev, isOpen: false }))}
                  className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-amber-500/20"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{serviceModal.isEditing ? 'Guardar Cambios' : 'Crear Servicio'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1. Modal Aviso de Retraso Clima / Tráfico */}
      {delayModal.isOpen && delayModal.appointment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="max-w-sm sm:max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                  <CloudRain className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Aviso de Retraso al Cliente</h3>
                  <p className="text-[11px] text-neutral-400">
                    {delayModal.appointment.client.full_name} ({delayModal.appointment.start_time.slice(0, 5)})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDelayModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-neutral-500 hover:text-white transition p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="text-xs font-semibold text-neutral-300 block">
                Selecciona tiempo y motivo estimado:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDelayModal((prev) => ({ ...prev, delayMinutes: 15, reasonType: 'clima' }))
                  }
                  className={`p-2.5 rounded-xl border text-left flex flex-col gap-0.5 transition ${
                    delayModal.delayMinutes === 15 && delayModal.reasonType === 'clima'
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                  }`}
                >
                  <span className="font-bold text-white flex items-center gap-1.5">🌧️ +15 minutos</span>
                  <span className="text-[10px] text-neutral-400">Lluvia o mal tiempo</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setDelayModal((prev) => ({ ...prev, delayMinutes: 30, reasonType: 'clima' }))
                  }
                  className={`p-2.5 rounded-xl border text-left flex flex-col gap-0.5 transition ${
                    delayModal.delayMinutes === 30 && delayModal.reasonType === 'clima'
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                  }`}
                >
                  <span className="font-bold text-white flex items-center gap-1.5">🌧️ +30 minutos</span>
                  <span className="text-[10px] text-neutral-400">Lluvia torrencial</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setDelayModal((prev) => ({ ...prev, delayMinutes: 15, reasonType: 'trafico' }))
                  }
                  className={`p-2.5 rounded-xl border text-left flex flex-col gap-0.5 transition ${
                    delayModal.delayMinutes === 15 && delayModal.reasonType === 'trafico'
                      ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                      : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                  }`}
                >
                  <span className="font-bold text-white flex items-center gap-1.5">🛵 +15 minutos</span>
                  <span className="text-[10px] text-neutral-400">Tráfico en la vía</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setDelayModal((prev) => ({ ...prev, delayMinutes: 30, reasonType: 'trafico' }))
                  }
                  className={`p-2.5 rounded-xl border text-left flex flex-col gap-0.5 transition ${
                    delayModal.delayMinutes === 30 && delayModal.reasonType === 'trafico'
                      ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                      : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                  }`}
                >
                  <span className="font-bold text-white flex items-center gap-1.5">🛵 +30 minutos</span>
                  <span className="text-[10px] text-neutral-400">Congestión pesada</span>
                </button>
              </div>

              {/* Custom Reason */}
              <div className="space-y-1 pt-1">
                <label className="text-[11px] text-neutral-400">
                  Detalle adicional voluntario (opcional):
                </label>
                <input
                  type="text"
                  value={delayModal.customReason}
                  onChange={(e) => setDelayModal((prev) => ({ ...prev, customReason: e.target.value }))}
                  placeholder="Ej. Esperando que escampe un poco en la vía..."
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500 transition"
                />
              </div>

              {/* Live Preview Box */}
              <div className="p-3 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-1.5">
                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
                  Vista Previa Mensaje de WhatsApp:
                </span>
                <p className="text-xs text-neutral-300 leading-relaxed italic">
                  "{getDelayMessageText(delayModal)}"
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDelayModal((prev) => ({ ...prev, isOpen: false }))}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 transition"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={handleSendDelayWhatsApp}
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-emerald-600/20"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Modal Cancelar Cita */}
      {cancelModal.isOpen && cancelModal.appointment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="max-w-sm sm:max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center">
                  <Ban className="w-4 h-4 text-rose-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Cancelar Cita</h3>
                  <p className="text-[11px] text-neutral-400">
                    {cancelModal.appointment.client.full_name} ({cancelModal.appointment.start_time.slice(0, 5)})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCancelModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-neutral-500 hover:text-white transition p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-neutral-400 text-xs">
                Selecciona el motivo de cancelación. La cita se moverá al registro de finalizadas del día para mantener las finanzas precisas.
              </p>

              <label className="text-xs font-semibold text-neutral-300 block">
                Motivo principal:
              </label>
              <div className="space-y-1.5">
                {[
                  'Cancelado por el cliente',
                  'Lluvia extrema / Mal clima',
                  'Inconveniente mecánico / Moto',
                  'Fuerza mayor / Imprevisto personal',
                  'Otro motivo',
                ].map((reason) => (
                  <label
                    key={reason}
                    onClick={() => setCancelModal((prev) => ({ ...prev, selectedReason: reason }))}
                    className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                      cancelModal.selectedReason === reason
                        ? 'bg-rose-500/10 border-rose-500/40 text-rose-300 font-semibold'
                        : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                    }`}
                  >
                    <span>{reason}</span>
                    <input
                      type="radio"
                      name="cancelReason"
                      checked={cancelModal.selectedReason === reason}
                      onChange={() => {}}
                      className="w-3.5 h-3.5 text-rose-500 focus:ring-0"
                    />
                  </label>
                ))}
              </div>

              {cancelModal.selectedReason === 'Otro motivo' && (
                <div className="space-y-1 pt-1">
                  <label className="text-[11px] text-neutral-400">
                    Escribe el motivo detallado:
                  </label>
                  <input
                    type="text"
                    value={cancelModal.customReason}
                    onChange={(e) => setCancelModal((prev) => ({ ...prev, customReason: e.target.value }))}
                    placeholder="Ej. El cliente tuvo que salir de urgencia..."
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-rose-500 transition"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCancelModal((prev) => ({ ...prev, isOpen: false }))}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 transition"
              >
                No cancelar
              </button>
              <button
                type="button"
                disabled={cancelModal.isSubmitting}
                onClick={handleConfirmCancelAppointment}
                className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-rose-600/20 disabled:opacity-50"
              >
                {cancelModal.isSubmitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Cancelando...</span>
                  </>
                ) : (
                  <>
                    <Ban className="w-3.5 h-3.5" />
                    <span>Confirmar Cancelación</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Modal Reprogramación Rápida */}
      {rescheduleModal.isOpen && rescheduleModal.appointment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="max-w-sm sm:max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
                  <CalendarClock className="w-4 h-4 text-blue-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Reprogramación Rápida</h3>
                  <p className="text-[11px] text-neutral-400">{rescheduleModal.appointment.client.full_name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-neutral-500 hover:text-white transition p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Current info pill */}
              <div className="p-3 bg-neutral-950/80 rounded-2xl border border-neutral-800 flex items-center justify-between">
                <span className="text-neutral-400">Horario actual:</span>
                <span className="font-bold text-white font-mono">
                  {rescheduleModal.appointment.appointment_date} ({rescheduleModal.appointment.start_time.slice(0, 5)})
                </span>
              </div>

              {/* Quick action: Pasar a mañana */}
              <button
                type="button"
                onClick={() => {
                  const tomorrowDateStr = getTomorrowDateString(rescheduleModal.appointment?.appointment_date || selectedDate);
                  setRescheduleModal((prev) => ({
                    ...prev,
                    newDate: tomorrowDateStr,
                  }));
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 text-blue-400 text-xs font-semibold flex items-center justify-center gap-2 transition"
              >
                <span>⚡ Pasar cita para Mañana ({getTomorrowDateString(rescheduleModal.appointment.appointment_date)})</span>
              </button>

              {/* Date and Time inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-300">Nueva Fecha:</label>
                  <input
                    type="date"
                    value={rescheduleModal.newDate}
                    min={selectedDate}
                    onChange={(e) => setRescheduleModal((prev) => ({ ...prev, newDate: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500 transition [color-scheme:dark]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-neutral-300">Nueva Hora:</label>
                  <input
                    type="time"
                    value={rescheduleModal.newTime}
                    onChange={(e) => setRescheduleModal((prev) => ({ ...prev, newTime: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500 transition [color-scheme:dark]"
                  />
                </div>
              </div>

              {/* Checkbox WhatsApp */}
              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rescheduleModal.notifyWhatsapp}
                  onChange={(e) => setRescheduleModal((prev) => ({ ...prev, notifyWhatsapp: e.target.checked }))}
                  className="w-4 h-4 rounded border-neutral-800 bg-neutral-950 text-emerald-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                />
                <span className="text-neutral-300 text-xs">
                  Notificar automáticamente por WhatsApp al cliente
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRescheduleModal((prev) => ({ ...prev, isOpen: false }))}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={rescheduleModal.isSubmitting || !rescheduleModal.newDate || !rescheduleModal.newTime}
                onClick={handleConfirmRescheduleAppointment}
                className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-amber-500/20 disabled:opacity-50"
              >
                {rescheduleModal.isSubmitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirmar Cambio</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification General */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 animate-fadeIn pointer-events-none max-w-sm sm:max-w-md">
          <div
            className={`border px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 backdrop-blur-md transition-all duration-200 ${
              theme === 'light'
                ? toastMessage.type === 'error'
                  ? 'bg-white/95 border-rose-300 text-slate-900 shadow-rose-950/10'
                  : toastMessage.type === 'info'
                  ? 'bg-white/95 border-blue-300 text-slate-900 shadow-blue-950/10'
                  : 'bg-white/95 border-emerald-300 text-slate-900 shadow-emerald-950/10'
                : toastMessage.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/40 text-neutral-100 shadow-black/40'
                : toastMessage.type === 'info'
                ? 'bg-blue-950/95 border-blue-500/40 text-neutral-100 shadow-black/40'
                : 'bg-neutral-900/95 border-emerald-500/40 text-neutral-100 shadow-black/40'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                theme === 'light'
                  ? toastMessage.type === 'error'
                    ? 'bg-rose-100 border-rose-200 text-rose-600'
                    : toastMessage.type === 'info'
                    ? 'bg-blue-100 border-blue-200 text-blue-600'
                    : 'bg-emerald-100 border-emerald-200 text-emerald-600'
                  : toastMessage.type === 'error'
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                  : toastMessage.type === 'info'
                  ? 'bg-blue-500/20 border-blue-500/40 text-blue-400'
                  : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
              }`}
            >
              {toastMessage.type === 'error' ? (
                <XCircle className="w-5 h-5" />
              ) : toastMessage.type === 'info' ? (
                <CalendarClock className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className={`text-xs font-bold ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
                {toastMessage.title}
              </div>
              <div className={`text-[11px] ${theme === 'light' ? 'text-slate-600' : 'text-neutral-300'}`}>
                {toastMessage.message}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification for Base Location */}
      {baseLocationSuccess && (
        <div className="fixed bottom-6 right-6 z-50 animate-fadeIn pointer-events-none max-w-sm sm:max-w-md">
          <div
            className={`border px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 backdrop-blur-md transition-all duration-200 ${
              theme === 'light'
                ? 'bg-white/95 border-emerald-300 text-slate-900 shadow-emerald-950/10'
                : 'bg-neutral-900/95 border-emerald-500/40 text-neutral-100 shadow-black/40'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                theme === 'light'
                  ? 'bg-emerald-100 border-emerald-200 text-emerald-600'
                  : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
              }`}
            >
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className={`text-xs font-bold ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>
                Ubicación Base Actualizada
              </div>
              <div className={`text-[11px] ${theme === 'light' ? 'text-slate-600' : 'text-neutral-400'}`}>
                {baseLocationSuccess}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BarberDashboardPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-[#0A0A0B] flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-amber-500/20 border-t-amber-500 rounded-full animate-spin" />
        </div>
      }
    >
      <BarberDashboardContent />
    </React.Suspense>
  );
}
