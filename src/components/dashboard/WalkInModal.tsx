'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Sparkles,
  Scissors,
  Phone,
  User,
  Clock,
  DollarSign,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  CreditCard,
  Banknote,
  Smartphone,
  MapPin,
  Check,
} from 'lucide-react';
import { Service, PaymentMethod, TransferItem, AppointmentWithDetails, OperationMode, ServiceMode, BarberConfig } from '@/types/database';
import { createWalkInAppointment, CreateWalkInInput } from '@/services/dashboard';
import { formatCOP } from '@/lib/utils';

interface WalkInModalProps {
  isOpen: boolean;
  onClose: () => void;
  services: Service[];
  availableBanks: { id: string; label: string }[];
  operationMode?: OperationMode;
  barberConfig?: BarberConfig | null;
  barberId?: string | null;
  onSuccess: (appointment: AppointmentWithDetails, mode: 'en_sitio' | 'completada') => void;
}

export default function WalkInModal({
  isOpen,
  onClose,
  services,
  availableBanks,
  operationMode = 'domicilio',
  barberConfig,
  barberId,
  onSuccess,
}: WalkInModalProps) {
  // Form fields
  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [mode, setMode] = useState<'en_sitio' | 'completada'>('en_sitio');
  const [serviceMode, setServiceMode] = useState<ServiceMode>(operationMode === 'local' ? 'local' : 'domicilio');

  // Direct payment state (for mode === 'completada')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [cashAmount, setCashAmount] = useState<number>(0);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);

  // GPS Coordinates & Status
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'searching' | 'found' | 'fallback'>('searching');

  // Loading & Error
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active services
  const activeServices = useMemo(() => {
    return services.filter((s) => s.active);
  }, [services]);

  // Selected Service object
  const currentService = useMemo(() => {
    return activeServices.find((s) => s.id === selectedServiceId) || activeServices[0] || null;
  }, [activeServices, selectedServiceId]);

  // Total price of selected service
  const servicePrice = currentService ? Number(currentService.price) : 0;

  // Track previous open state to only reset when modal is first opened
  const wasOpenRef = React.useRef(false);

  // Initialize selected service & defaults ONLY on modal opening (never when selecting a service)
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setClientName('');
      setPhone('');
      setErrorMessage(null);
      setMode('en_sitio');
      setPaymentMethod('efectivo');
      const initialServiceMode: ServiceMode = operationMode === 'local' ? 'local' : 'domicilio';
      setServiceMode(initialServiceMode);

      if (activeServices.length > 0) {
        setSelectedServiceId(activeServices[0].id);
        setCashAmount(Number(activeServices[0].price));
      }

      // Try capturing GPS only when not strictly local
      if (initialServiceMode === 'local') {
        setGpsCoords(null);
        setGpsStatus('fallback');
      } else if (navigator.geolocation) {
        setGpsStatus('searching');
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            setGpsStatus('found');
          },
          (err) => {
            console.warn('[WalkInModal] GPS error or denied:', err.message);
            setGpsStatus('fallback');
          },
          { timeout: 5000, enableHighAccuracy: true }
        );
      } else {
        setGpsStatus('fallback');
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, activeServices]);

  // Helper to generate a typed transfer row
  const createTransferRow = (bank: any, amount: number): TransferItem => ({
    id: Math.random().toString(36).substring(2, 9),
    bank,
    amount,
  });

  // Adjust default cash amount when selected service or payment method changes
  useEffect(() => {
    if (!currentService) return;
    const price = Number(currentService.price);

    if (paymentMethod === 'efectivo') {
      setCashAmount(price);
      setTransfers([]);
    } else if (paymentMethod === 'transferencia') {
      setCashAmount(0);
      const defaultBank = availableBanks[0]?.id || 'nequi';
      setTransfers([createTransferRow(defaultBank, price)]);
    } else if (paymentMethod === 'mixto') {
      const half = Math.floor(price / 2);
      setCashAmount(half);
      const defaultBank = availableBanks[0]?.id || 'nequi';
      setTransfers([createTransferRow(defaultBank, price - half)]);
    }
  }, [currentService?.id, paymentMethod, availableBanks]);

  // Calculate payment balance for mode === 'completada'
  const totalTransfers = useMemo(() => {
    return transfers.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  }, [transfers]);

  const totalRegistered = useMemo(() => {
    if (paymentMethod === 'efectivo') return Number(cashAmount) || 0;
    if (paymentMethod === 'transferencia') return totalTransfers;
    return (Number(cashAmount) || 0) + totalTransfers;
  }, [paymentMethod, cashAmount, totalTransfers]);

  const balanceDiff = servicePrice - totalRegistered;
  const isPaymentValid = Math.abs(balanceDiff) === 0;

  // Add transfer row (up to 3)
  const handleAddTransfer = () => {
    if (transfers.length >= 3) return;
    const defaultBank = availableBanks[0]?.id || 'nequi';
    const remaining = Math.max(0, balanceDiff);
    setTransfers((prev) => [...prev, createTransferRow(defaultBank, remaining)]);
  };

  const handleRemoveTransfer = (index: number) => {
    setTransfers((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateTransfer = (index: number, field: 'bank' | 'amount' | 'reference', value: any) => {
    setTransfers((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = clientName.trim();
    if (!trimmedName) {
      setErrorMessage('Por favor ingresa el nombre o alias del cliente.');
      return;
    }

    if (!currentService) {
      setErrorMessage('Debes seleccionar un servicio del catálogo.');
      return;
    }

    if (mode === 'completada' && !isPaymentValid) {
      if (balanceDiff > 0) {
        setErrorMessage(`Faltan ${formatCOP(balanceDiff)} para completar el total del servicio.`);
      } else {
        setErrorMessage(`El monto registrado excede el precio en ${formatCOP(Math.abs(balanceDiff))}.`);
      }
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: CreateWalkInInput = {
        clientName: trimmedName,
        phone: phone.trim() || undefined,
        serviceId: currentService.id,
        price: servicePrice,
        durationMinutes: currentService.duration_minutes,
        mode,
        serviceMode,
        barberId,
        gpsCoords: serviceMode === 'local' ? null : gpsCoords,
      };

      if (mode === 'completada') {
        payload.paymentDetails = {
          payment_method: paymentMethod,
          cash_amount: paymentMethod === 'transferencia' ? 0 : Number(cashAmount) || 0,
          transfer_amount: paymentMethod === 'efectivo' ? 0 : totalTransfers,
          transfer_breakdown: paymentMethod === 'efectivo' ? [] : transfers,
        };
      }

      const result = await createWalkInAppointment(payload);

      if (!result.success || !result.appointment) {
        setErrorMessage(result.error || 'No se pudo registrar la cita espontánea.');
        setIsSubmitting(false);
        return;
      }

      // Success callback
      onSuccess(result.appointment, mode);
      onClose();
    } catch (err: any) {
      console.error('[WalkInModal] Error submitting:', err);
      setErrorMessage(err.message || 'Error inesperado al crear el servicio.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-neutral-900 border border-amber-500/30 rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl shadow-black/80 overflow-hidden">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between bg-gradient-to-r from-amber-500/10 via-neutral-900 to-neutral-900">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">Servicio Espontáneo</h3>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-amber-500 text-neutral-950">
                  Walk-in
                </span>
              </div>
              <p className="text-[11px] text-neutral-400">
                Atención rápida sin reserva previa en Montería
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form Content */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 scrollbar-thin">
          
          {/* Selector de Modalidad (Híbrido) o Indicador de Punto de Atención */}
          {operationMode === 'hibrido' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setServiceMode('local')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  serviceMode === 'local'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-400'
                    : 'bg-neutral-950/60 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <span>💈</span>
                <span>En el Local</span>
              </button>
              <button
                type="button"
                onClick={() => setServiceMode('domicilio')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  serviceMode === 'domicilio'
                    ? 'bg-blue-500/15 border-blue-500 text-blue-400'
                    : 'bg-neutral-950/60 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <span>🛵</span>
                <span>A Domicilio</span>
              </button>
            </div>
          )}

          {/* GPS Status Indicator / Local Indicator */}
          <div className="flex items-center justify-between text-[11px] px-3 py-1.5 rounded-xl bg-neutral-950/60 border border-neutral-800">
            <div className="flex items-center gap-1.5 text-neutral-400">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>Punto de Atención:</span>
            </div>
            {serviceMode === 'local' ? (
              <span className="text-amber-400 font-semibold truncate max-w-[200px]">
                💈 En el Local ({barberConfig?.base_address || 'Sede Principal'})
              </span>
            ) : gpsStatus === 'found' ? (
              <span className="text-emerald-400 font-semibold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Ubicación GPS capturada
              </span>
            ) : gpsStatus === 'searching' ? (
              <span className="text-amber-400/80 animate-pulse">Obteniendo coordenadas...</span>
            ) : (
              <span className="text-neutral-400">Ubicación Base</span>
            )}
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Campo 1: Nombre del Cliente */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              Nombre o Alias del Cliente <span className="text-amber-400">*</span>
            </label>
            <div className="relative">
              <User className="absolute left-3 top-2.5 w-4 h-4 text-neutral-500" />
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="ej. Don Carlos / Vecino Calasanz"
                required
                className="w-full bg-neutral-950 border border-neutral-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-sm text-white placeholder-neutral-600 focus:outline-none transition"
              />
            </div>
          </div>

          {/* Campo 2: Celular (Opcional) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-neutral-300">
                Celular / WhatsApp <span className="text-neutral-500 text-[11px] font-normal">(Opcional)</span>
              </label>
              <span className="text-[10px] text-neutral-500">Para vincular historial</span>
            </div>
            <div className="relative">
              <Phone className="absolute left-3 top-2.5 w-4 h-4 text-neutral-500" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="300 123 4567"
                maxLength={10}
                className="w-full bg-neutral-950 border border-neutral-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-sm text-white placeholder-neutral-600 focus:outline-none transition"
              />
            </div>
          </div>

          {/* Campo 3: Selección de Servicio */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              Servicio a Prestar <span className="text-amber-400">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
              {activeServices.map((svc) => {
                const isSelected = svc.id === currentService?.id;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => setSelectedServiceId(svc.id)}
                    className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-500 text-white shadow-sm shadow-amber-500/20'
                        : 'bg-neutral-950/70 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-bold truncate">{svc.name}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    </div>
                    <div className="flex items-center justify-between mt-1 text-[11px]">
                      <span className="text-neutral-400 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-neutral-500" />
                        {svc.duration_minutes} min
                      </span>
                      <span className="font-bold text-amber-400">
                        {formatCOP(Number(svc.price))}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selector de Modo: Iniciar Atención vs Cobrar Directo */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              Estado Inicial de la Cita
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('en_sitio')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 ${
                  mode === 'en_sitio'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-sm'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <Scissors className="w-4 h-4 text-amber-400" />
                <span>{serviceMode === 'local' ? 'En Silla Ahora' : 'Atender Ahora (En Sitio)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('completada')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 ${
                  mode === 'completada'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-sm'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Cobrar y Finalizar</span>
              </button>
            </div>
          </div>

          {/* Sección de Pago Express si se eligió 'completada' */}
          {mode === 'completada' && (
            <div className="p-3.5 rounded-xl bg-neutral-950 border border-emerald-500/30 space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4" /> Cobro Inmediato
                </span>
                <span className="text-xs font-bold text-white">
                  Total: {formatCOP(servicePrice)}
                </span>
              </div>

              {/* Selector de Método de Pago */}
              <div className="grid grid-cols-3 gap-1.5">
                {(['efectivo', 'transferencia', 'mixto'] as PaymentMethod[]).map((method) => {
                  const isSelected = paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold capitalize transition flex items-center justify-center gap-1.5 ${
                        isSelected
                          ? 'bg-amber-500 text-neutral-950 border-amber-400'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                      }`}
                    >
                      {method === 'efectivo' && <Banknote className="w-3.5 h-3.5" />}
                      {method === 'transferencia' && <Smartphone className="w-3.5 h-3.5" />}
                      {method === 'mixto' && <CreditCard className="w-3.5 h-3.5" />}
                      {method}
                    </button>
                  );
                })}
              </div>

              {/* Efectivo */}
              {(paymentMethod === 'efectivo' || paymentMethod === 'mixto') && (
                <div>
                  <label className="text-[11px] font-semibold text-neutral-400 mb-1 block">
                    Monto en Efectivo (COP)
                  </label>
                  <input
                    type="number"
                    value={cashAmount || ''}
                    onChange={(e) => setCashAmount(Number(e.target.value) || 0)}
                    placeholder="0"
                    min={0}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}

              {/* Transferencias */}
              {(paymentMethod === 'transferencia' || paymentMethod === 'mixto') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-neutral-400">
                      Transferencias ({transfers.length}/3)
                    </span>
                    {transfers.length < 3 && (
                      <button
                        type="button"
                        onClick={handleAddTransfer}
                        className="text-[10px] text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> Agregar Transferencia
                      </button>
                    )}
                  </div>

                  {transfers.map((t, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <select
                        value={t.bank}
                        onChange={(e) => handleUpdateTransfer(idx, 'bank', e.target.value)}
                        className="bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none"
                      >
                        {availableBanks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        value={t.amount || ''}
                        onChange={(e) => handleUpdateTransfer(idx, 'amount', Number(e.target.value) || 0)}
                        placeholder="Monto"
                        min={0}
                        className="flex-1 bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                      />

                      {transfers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTransfer(idx)}
                          className="p-1.5 text-neutral-500 hover:text-rose-400 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Balance Validation Pill */}
              <div
                className={`p-2 rounded-lg text-[11px] font-semibold flex items-center justify-between ${
                  isPaymentValid
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                }`}
              >
                <span>Suma Total Registrada:</span>
                <span>
                  {formatCOP(totalRegistered)} / {formatCOP(servicePrice)}
                  {isPaymentValid ? ' ✓ Cuadrado' : ` (${balanceDiff > 0 ? `Faltan ${formatCOP(balanceDiff)}` : `Sobran ${formatCOP(Math.abs(balanceDiff))}`})`}
                </span>
              </div>
            </div>
          )}

          {/* Submit & Cancel Buttons */}
          <div className="pt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 py-2.5 rounded-xl border border-neutral-800 text-xs font-bold text-neutral-400 hover:text-white hover:bg-neutral-800 transition"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={isSubmitting || (mode === 'completada' && !isPaymentValid)}
              className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-md ${
                mode === 'completada'
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950 shadow-emerald-500/20'
                  : 'bg-amber-500 hover:bg-amber-400 text-neutral-950 shadow-amber-500/20'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
              ) : mode === 'completada' ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Cobrar {formatCOP(servicePrice)}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Registrar Walk-in</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
