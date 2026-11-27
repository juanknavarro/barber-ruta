'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Users,
  CheckCircle2,
  Ban,
  Plus,
  Edit2,
  Trash2,
  Copy,
  CalendarPlus,
  LogOut,
  ExternalLink,
  Search,
  AlertCircle,
  X,
  Clock,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { APP_NAME } from '@/lib/brand';
import { logoutAdmin } from '@/services/auth';
import {
  SuperAdminBarber,
  listBarbers,
  createBarber,
  updateBarber,
  deleteBarber,
} from '@/services/superadmin';
import { SubscriptionStatus } from '@/types/database';

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function SuperAdminPage() {
  const router = useRouter();
  const [barbers, setBarbers] = useState<SuperAdminBarber[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [nowTs, setNowTs] = useState<number>(0);
  const [toastMsg, setToastMsg] = useState<{ title: string; detail: string; type: 'success' | 'error' } | null>(null);

  // Create/Edit Modal
  const [formModal, setFormModal] = useState<{
    isOpen: boolean;
    isEditing: boolean;
    barberId: string | null;
    full_name: string;
    business_name: string;
    email: string;
    username: string;
    identification: string;
    slug: string;
    slugManuallyEdited: boolean;
    password: string;
    plan_name: string;
    subscription_status: SubscriptionStatus;
    subscription_expires_at: string;
    active: boolean;
    isSubmitting: boolean;
    error: string | null;
  }>({
    isOpen: false,
    isEditing: false,
    barberId: null,
    full_name: '',
    business_name: '',
    email: '',
    username: '',
    identification: '',
    slug: '',
    slugManuallyEdited: false,
    password: '',
    plan_name: 'pro',
    subscription_status: 'active',
    subscription_expires_at: '',
    active: true,
    isSubmitting: false,
    error: null,
  });

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<SuperAdminBarber | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showToast = (title: string, detail: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ title, detail, type });
    setTimeout(() => setToastMsg(null), 3500);
  };

  const fetchAll = async () => {
    setIsLoading(true);
    const res = await listBarbers();
    if (res.success && res.barbers) {
      setBarbers(res.barbers);
    } else if (res.error) {
      showToast('Error', res.error, 'error');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    setNowTs(Date.now());
    fetchAll();
  }, []);

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const kpis = useMemo(() => {
    let activeOrTrial = 0;
    let suspendedOrExpired = 0;

    for (const b of barbers) {
      const isExpired =
        nowTs > 0 && b.subscription_expires_at
          ? new Date(b.subscription_expires_at).getTime() < nowTs
          : false;
      if (!b.active || b.subscription_status === 'suspended' || isExpired) {
        suspendedOrExpired++;
      } else {
        activeOrTrial++;
      }
    }

    return {
      total: barbers.length,
      activeOrTrial,
      suspendedOrExpired,
    };
  }, [barbers, nowTs]);

  const filteredBarbers = useMemo(() => {
    if (!searchTerm.trim()) return barbers;
    const q = searchTerm.toLowerCase();
    return barbers.filter(
      (b) =>
        b.full_name.toLowerCase().includes(q) ||
        b.business_name.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        (b.slug || '').toLowerCase().includes(q) ||
        b.identification.includes(q)
    );
  }, [barbers, searchTerm]);

  const openCreateModal = () => {
    setFormModal({
      isOpen: true,
      isEditing: false,
      barberId: null,
      full_name: '',
      business_name: '',
      email: '',
      username: '',
      identification: '',
      slug: '',
      slugManuallyEdited: false,
      password: '',
      plan_name: 'pro',
      subscription_status: 'active',
      subscription_expires_at: addDaysISO(30),
      active: true,
      isSubmitting: false,
      error: null,
    });
  };

  const openEditModal = (barber: SuperAdminBarber) => {
    setFormModal({
      isOpen: true,
      isEditing: true,
      barberId: barber.id,
      full_name: barber.full_name,
      business_name: barber.business_name,
      email: barber.email,
      username: barber.username,
      identification: barber.identification,
      slug: barber.slug || '',
      slugManuallyEdited: true,
      password: '',
      plan_name: barber.plan_name || 'pro',
      subscription_status: barber.subscription_status || 'active',
      subscription_expires_at: barber.subscription_expires_at
        ? barber.subscription_expires_at.slice(0, 10)
        : '',
      active: barber.active,
      isSubmitting: false,
      error: null,
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormModal((prev) => ({ ...prev, isSubmitting: true, error: null }));

    const expiresIso = formModal.subscription_expires_at
      ? `${formModal.subscription_expires_at}T23:59:59.000Z`
      : null;

    if (formModal.isEditing && formModal.barberId) {
      const res = await updateBarber(formModal.barberId, {
        full_name: formModal.full_name,
        business_name: formModal.business_name,
        email: formModal.email,
        username: formModal.username,
        identification: formModal.identification,
        slug: formModal.slug,
        password: formModal.password || undefined,
        plan_name: formModal.plan_name,
        subscription_status: formModal.subscription_status,
        subscription_expires_at: expiresIso,
        active: formModal.active,
      });

      if (res.success && res.barber) {
        setBarbers((prev) => prev.map((b) => (b.id === res.barber!.id ? { ...b, ...res.barber! } : b)));
        setFormModal((prev) => ({ ...prev, isOpen: false, isSubmitting: false }));
        showToast('Barbero Actualizado', `Se guardaron los cambios de ${res.barber.business_name}.`);
      } else {
        setFormModal((prev) => ({
          ...prev,
          isSubmitting: false,
          error: res.error || 'No se pudo actualizar el barbero.',
        }));
      }
    } else {
      if (!formModal.password.trim()) {
        setFormModal((prev) => ({
          ...prev,
          isSubmitting: false,
          error: 'Debes asignar una contraseña inicial.',
        }));
        return;
      }

      const res = await createBarber({
        full_name: formModal.full_name,
        business_name: formModal.business_name,
        email: formModal.email,
        username: formModal.username || undefined,
        identification: formModal.identification,
        slug: formModal.slug || undefined,
        password: formModal.password,
        plan_name: formModal.plan_name,
        subscription_status: formModal.subscription_status,
        subscription_expires_at: expiresIso,
        active: formModal.active,
      });

      if (res.success && res.barber) {
        setBarbers((prev) => [res.barber!, ...prev]);
        setFormModal((prev) => ({ ...prev, isOpen: false, isSubmitting: false }));
        showToast('Barbero Creado', `Cuenta y configuración inicial creadas para ${res.barber.business_name}.`);
      } else {
        setFormModal((prev) => ({
          ...prev,
          isSubmitting: false,
          error: res.error || 'No se pudo crear el barbero.',
        }));
      }
    }
  };

  const handleToggleSuspend = async (barber: SuperAdminBarber) => {
    const shouldActivate = !barber.active || barber.subscription_status === 'suspended';
    const nextStatus: SubscriptionStatus = shouldActivate ? 'active' : 'suspended';
    const res = await updateBarber(barber.id, {
      active: shouldActivate,
      subscription_status: nextStatus,
    });

    if (res.success && res.barber) {
      setBarbers((prev) => prev.map((b) => (b.id === barber.id ? { ...b, ...res.barber! } : b)));
      showToast(
        shouldActivate ? 'Barbero Activado' : 'Suscripción Suspendida',
        `${barber.business_name} ahora está ${shouldActivate ? 'activo' : 'suspendido'}.`
      );
    } else {
      showToast('Error', res.error || 'No se pudo cambiar el estado.', 'error');
    }
  };

  const handleExtend30Days = async (barber: SuperAdminBarber) => {
    const baseDate =
      barber.subscription_expires_at && new Date(barber.subscription_expires_at) > new Date()
        ? new Date(barber.subscription_expires_at)
        : new Date();
    baseDate.setDate(baseDate.getDate() + 30);
    const newExpiry = baseDate.toISOString();

    const res = await updateBarber(barber.id, {
      active: true,
      subscription_status: 'active',
      subscription_expires_at: newExpiry,
    });

    if (res.success && res.barber) {
      setBarbers((prev) => prev.map((b) => (b.id === barber.id ? { ...b, ...res.barber! } : b)));
      showToast('+30 Días Aplicados', `Suscripción renovada hasta ${newExpiry.slice(0, 10)}.`);
    } else {
      showToast('Error', res.error || 'No se pudo renovar.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    const res = await deleteBarber(deleteTarget.id);
    setIsDeleting(false);

    if (res.success) {
      setBarbers((prev) => prev.filter((b) => b.id !== deleteTarget.id));
      showToast('Barbero Eliminado', `Se eliminó la cuenta de ${deleteTarget.business_name}.`);
      setDeleteTarget(null);
    } else {
      showToast('Error al Eliminar', res.error || 'No se pudo eliminar el registro.', 'error');
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col pb-12">
      {/* Top Header */}
      <header className="border-b border-neutral-800 bg-neutral-900/70 backdrop-blur px-4 py-3.5 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" businessName={APP_NAME} />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2 truncate">
                <span className="truncate">{APP_NAME}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 font-bold uppercase tracking-wider shrink-0">
                  SuperAdmin
                </span>
              </h1>
              <p className="text-[11px] text-neutral-400 truncate">
                Gestión Multi-Tenant, Barberos y Suscripciones
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/dashboard"
              className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs font-semibold text-neutral-300 hover:text-white flex items-center gap-1.5 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Vista Barbero</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span className="hidden sm:inline">Cerrar Sesión</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 pt-6 space-y-6">
        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="p-5 rounded-3xl bg-neutral-900/90 border border-neutral-800 shadow-lg flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Total Barberos
              </span>
              <div className="text-3xl font-black text-white mt-1">{kpis.total}</div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 rounded-3xl bg-neutral-900/90 border border-emerald-500/25 shadow-lg flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Activos / En Prueba
              </span>
              <div className="text-3xl font-black text-emerald-400 mt-1">{kpis.activeOrTrial}</div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 rounded-3xl bg-neutral-900/90 border border-rose-500/25 shadow-lg flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                Suspendidos / Vencidos
              </span>
              <div className="text-3xl font-black text-rose-400 mt-1">{kpis.suspendedOrExpired}</div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center">
              <Ban className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Search + Create Button Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-neutral-900/80 border border-neutral-800 rounded-2xl p-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar barbero por nombre, negocio, correo, slug o cédula..."
              className="w-full pl-10 pr-4 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-extrabold text-xs flex items-center justify-center gap-2 transition shadow-lg shadow-amber-500/20 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Crear Barbero</span>
          </button>
        </div>

        {/* Barbers List */}
        {isLoading ? (
          <div className="py-16 text-center text-neutral-400 bg-neutral-900/40 rounded-3xl border border-neutral-800 text-xs">
            Cargando barberos registrados...
          </div>
        ) : filteredBarbers.length === 0 ? (
          <div className="py-16 text-center text-neutral-500 bg-neutral-900/40 rounded-3xl border border-neutral-800 text-xs space-y-2">
            <ShieldCheck className="w-8 h-8 text-neutral-600 mx-auto" />
            <p>No se encontraron barberos con ese criterio.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {filteredBarbers.map((barber) => {
              const isExpired =
                nowTs > 0 && barber.subscription_expires_at
                  ? new Date(barber.subscription_expires_at).getTime() < nowTs
                  : false;
              const isSuspended = !barber.active || barber.subscription_status === 'suspended';
              const publicUrl = barber.slug ? `${baseUrl}/agendar?b=${barber.slug}` : `${baseUrl}/agendar`;

              return (
                <div
                  key={barber.id}
                  className={`p-4 sm:p-5 rounded-3xl bg-neutral-900/90 border transition space-y-3.5 shadow-lg ${
                    isSuspended || isExpired ? 'border-rose-500/30' : 'border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <BrandLogo logoUrl={barber.logo_url} businessName={barber.business_name} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                            {barber.business_name}
                          </h3>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                              isSuspended
                                ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                                : isExpired
                                ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                : barber.subscription_status === 'trial'
                                ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                                : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {isSuspended
                              ? 'Suspendido'
                              : isExpired
                              ? 'Vencido'
                              : barber.subscription_status === 'trial'
                              ? 'Prueba'
                              : 'Activo'}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-neutral-950 border border-neutral-800 text-neutral-400 uppercase">
                            Plan {barber.plan_name || 'pro'}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-400 truncate mt-0.5">
                          {barber.full_name} • {barber.email} • CC {barber.identification}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 mt-1">
                          <span className="font-mono text-amber-400/90">/{barber.slug || 'sin-slug'}</span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Vence:{' '}
                            <strong className={isExpired ? 'text-rose-400' : 'text-neutral-300'}>
                              {barber.subscription_expires_at
                                ? barber.subscription_expires_at.slice(0, 10)
                                : 'Sin vencimiento'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(publicUrl);
                          showToast('Enlace Copiado', publicUrl);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[11px] font-semibold text-neutral-300 flex items-center gap-1 transition cursor-pointer"
                        title="Copiar enlace público para clientes"
                      >
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                        <span>Copiar Link</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExtend30Days(barber)}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-[11px] font-bold text-emerald-400 flex items-center gap-1 transition cursor-pointer"
                        title="Sumar 30 días y activar suscripción"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        <span>+30 Días</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleSuspend(barber)}
                        className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                          isSuspended
                            ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                            : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-400'
                        }`}
                      >
                        {isSuspended ? 'Activar' : 'Suspender'}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(barber)}
                        className="p-2 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white transition cursor-pointer"
                        title="Editar barbero"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(barber)}
                        className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 transition cursor-pointer"
                        title="Eliminar barbero"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Create / Edit Modal */}
      {formModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="max-w-lg w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-extrabold text-white">
                {formModal.isEditing ? 'Editar Barbero' : 'Crear Nuevo Barbero'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModal((prev) => ({ ...prev, isOpen: false }))}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formModal.error && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{formModal.error}</span>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">Nombre Completo *</label>
                  <input
                    type="text"
                    required
                    value={formModal.full_name}
                    onChange={(e) => setFormModal((p) => ({ ...p, full_name: e.target.value }))}
                    placeholder="Ej. Andrés Martínez"
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">Nombre del Negocio *</label>
                  <input
                    type="text"
                    required
                    value={formModal.business_name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormModal((p) => ({
                        ...p,
                        business_name: val,
                        slug: p.slugManuallyEdited ? p.slug : slugify(val),
                      }));
                    }}
                    placeholder="Ej. Barbería El Rey"
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">Correo Electrónico *</label>
                  <input
                    type="email"
                    required
                    value={formModal.email}
                    onChange={(e) => setFormModal((p) => ({ ...p, email: e.target.value }))}
                    placeholder="barbero@correo.com"
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">Identificación / Cédula *</label>
                  <input
                    type="text"
                    required
                    value={formModal.identification}
                    onChange={(e) => setFormModal((p) => ({ ...p, identification: e.target.value }))}
                    placeholder="1067890123"
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">Slug Público (/agendar?b=...)</label>
                  <input
                    type="text"
                    required
                    value={formModal.slug}
                    onChange={(e) =>
                      setFormModal((p) => ({
                        ...p,
                        slug: slugify(e.target.value),
                        slugManuallyEdited: true,
                      }))
                    }
                    placeholder="barberia-el-rey"
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-amber-400 font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">
                    {formModal.isEditing ? 'Nueva Contraseña (opcional)' : 'Contraseña Inicial *'}
                  </label>
                  <input
                    type="password"
                    required={!formModal.isEditing}
                    value={formModal.password}
                    onChange={(e) => setFormModal((p) => ({ ...p, password: e.target.value }))}
                    placeholder={formModal.isEditing ? 'Dejar vacío para mantener' : 'Mín. 6 caracteres'}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">Plan</label>
                  <select
                    value={formModal.plan_name}
                    onChange={(e) => setFormModal((p) => ({ ...p, plan_name: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="trial">Trial (Piloto)</option>
                    <option value="pro">Pro (Suscripción)</option>
                    <option value="dedicated">Dedicado (Marca Blanca)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-300 mb-1">Estado Suscripción</label>
                  <select
                    value={formModal.subscription_status}
                    onChange={(e) =>
                      setFormModal((p) => ({
                        ...p,
                        subscription_status: e.target.value as SubscriptionStatus,
                        active: e.target.value !== 'suspended',
                      }))
                    }
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="active">Activo</option>
                    <option value="trial">En Prueba (Trial)</option>
                    <option value="suspended">Suspendido</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-neutral-300">Fecha de Vencimiento</label>
                  <div className="flex gap-1.5">
                    {[30, 60, 365].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() =>
                          setFormModal((p) => ({ ...p, subscription_expires_at: addDaysISO(days) }))
                        }
                        className="px-2 py-0.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[10px] text-amber-400 font-bold cursor-pointer"
                      >
                        +{days}d
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="date"
                  value={formModal.subscription_expires_at}
                  onChange={(e) =>
                    setFormModal((p) => ({ ...p, subscription_expires_at: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setFormModal((p) => ({ ...p, isOpen: false }))}
                  className="py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-semibold transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={formModal.isSubmitting}
                  className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-extrabold transition disabled:opacity-50"
                >
                  {formModal.isSubmitting
                    ? 'Guardando...'
                    : formModal.isEditing
                    ? 'Guardar Cambios'
                    : 'Crear Barbero'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="max-w-sm w-full bg-neutral-900 border border-rose-500/30 rounded-3xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-white">¿Eliminar Barbero?</h3>
            <p className="text-xs text-neutral-400">
              Se eliminará permanentemente a <strong className="text-white">{deleteTarget.business_name}</strong> ({deleteTarget.email}) y todos sus registros asociados. Esta acción no se puede deshacer.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white disabled:opacity-50"
              >
                {isDeleting ? 'Eliminando...' : 'Sí, Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 pointer-events-none">
          <div
            className={`px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-md text-xs ${
              toastMsg.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/40 text-rose-100'
                : 'bg-neutral-900/95 border-emerald-500/40 text-neutral-100'
            }`}
          >
            <div className="font-bold">{toastMsg.title}</div>
            <div className="text-[11px] text-neutral-300">{toastMsg.detail}</div>
          </div>
        </div>
      )}
    </div>
  );
}
