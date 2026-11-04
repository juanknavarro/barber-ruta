'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Users,
  MapPin,
  Clock,
  DollarSign,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  CreditCard,
  Banknote,
  Smartphone,
  Scissors,
  Check,
  Receipt,
  UserCheck,
} from 'lucide-react';
import { Service, PaymentMethod, TransferItem, AppointmentWithDetails } from '@/types/database';
import { createFamilyServiceAppointment, CreateFamilyServiceInput } from '@/services/dashboard';
import { formatCOP } from '@/lib/utils';

interface FamilyServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  parentAppointment: AppointmentWithDetails | null;
  services: Service[];
  availableBanks: { id: string; label: string }[];
  onSuccess: (appointment: AppointmentWithDetails, chargeMode: 'unificado' | 'separado') => void;
}

const RELATIONSHIP_OPTIONS = ['Hijo', 'Esposa', 'Hermano', 'Papá', 'Vecino', 'Otro'];

export default function FamilyServiceModal({
  isOpen,
  onClose,
  parentAppointment,
  services,
  availableBanks,
  onSuccess,
}: FamilyServiceModalProps) {
  // Form fields
  const [relationship, setRelationship] = useState<string>('Hijo');
  const [beneficiaryName, setBeneficiaryName] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [chargeMode, setChargeMode] = useState<'unificado' | 'separado'>('unificado');
  const [mode, setMode] = useState<'en_sitio' | 'completada'>('en_sitio');

  // Direct payment state (only active when chargeMode === 'separado' and mode === 'completada')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [cashAmount, setCashAmount] = useState<number>(0);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);

  // Submission & Error
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active services from catalog
  const activeServices = useMemo(() => {
    return services.filter((s) => s.active);
  }, [services]);

  // Selected Service
  const currentService = useMemo(() => {
    return activeServices.find((s) => s.id === selectedServiceId) || activeServices[0] || null;
  }, [activeServices, selectedServiceId]);

  const servicePrice = currentService ? Number(currentService.price) : 0;

  // Ref to track modal open/close transition so we DO NOT wipe text when clicking services
  const wasOpenRef = React.useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setRelationship('Hijo');
      setBeneficiaryName('');
      setErrorMessage(null);
      setChargeMode('unificado');
      setMode('en_sitio');
      setPaymentMethod('efectivo');

      if (activeServices.length > 0) {
        setSelectedServiceId(activeServices[0].id);
        setCashAmount(Number(activeServices[0].price));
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

  // Adjust payment amounts when payment method changes in separate charge mode
  useEffect(() => {
    if (!currentService || chargeMode !== 'separado') return;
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
  }, [currentService?.id, paymentMethod, chargeMode, availableBanks]);

  // Total transfers calculation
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!parentAppointment) {
      setErrorMessage('No hay una cita activa seleccionada.');
      return;
    }

    if (!currentService) {
      setErrorMessage('Selecciona un servicio para el familiar.');
      return;
    }

    if (chargeMode === 'separado' && mode === 'completada' && !isPaymentValid) {
      setErrorMessage(
        balanceDiff > 0
          ? `Faltan ${formatCOP(balanceDiff)} para completar el total.`
          : `El valor excede en ${formatCOP(Math.abs(balanceDiff))}.`
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: CreateFamilyServiceInput = {
        parentAppointmentId: parentAppointment.id,
        beneficiaryName: beneficiaryName.trim() || `${relationship} de ${parentAppointment.client.full_name}`,
        relationship,
        serviceId: currentService.id,
        price: servicePrice,
        durationMinutes: currentService.duration_minutes,
        chargeMode,
        mode: chargeMode === 'unificado' ? 'en_sitio' : mode,
      };

      if (chargeMode === 'separado' && mode === 'completada') {
        payload.paymentDetails = {
          payment_method: paymentMethod,
          cash_amount: paymentMethod === 'transferencia' ? 0 : Number(cashAmount) || 0,
          transfer_amount: paymentMethod === 'efectivo' ? 0 : totalTransfers,
          transfer_breakdown: paymentMethod === 'efectivo' ? [] : transfers,
        };
      }

      const result = await createFamilyServiceAppointment(payload);

      if (!result.success || !result.appointment) {
        setErrorMessage(result.error || 'No se pudo registrar el servicio familiar.');
        setIsSubmitting(false);
        return;
      }

      onSuccess(result.appointment, chargeMode);
      onClose();
    } catch (err: any) {
      console.error('[FamilyServiceModal] Error:', err);
      setErrorMessage(err.message || 'Error inesperado al registrar el servicio.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !parentAppointment) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-neutral-900 border border-amber-500/30 rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl shadow-black/80 overflow-hidden">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between bg-gradient-to-r from-amber-500/10 via-neutral-900 to-neutral-900">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">Servicio Familiar In Situ</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  Misma Parada
                </span>
              </div>
              <p className="text-[11px] text-neutral-400">
                Añadir corte a un miembro del hogar sin mover la moto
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

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 scrollbar-thin">
          
          {/* Ubicación y Titular Heredado */}
          <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-neutral-500 text-[11px] font-medium">Titular en la parada:</span>
              <span className="font-bold text-amber-400 flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5" />
                {parentAppointment.client.full_name}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-neutral-300">
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">{parentAppointment.client.address_text}</span>
              <span className="text-neutral-500 shrink-0 text-[10px]">(0m traslado)</span>
            </div>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Parentesco Chips */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              Parentesco / Beneficiario
            </label>
            <div className="flex flex-wrap gap-1.5">
              {RELATIONSHIP_OPTIONS.map((rel) => {
                const isSelected = relationship === rel;
                return (
                  <button
                    key={rel}
                    type="button"
                    onClick={() => {
                      setRelationship(rel);
                      if (!beneficiaryName || RELATIONSHIP_OPTIONS.includes(beneficiaryName)) {
                        setBeneficiaryName(rel);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-amber-500 text-neutral-950 font-bold shadow-sm shadow-amber-500/20'
                        : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:border-neutral-700'
                    }`}
                  >
                    {rel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Nombre específico opcional */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              Nombre del Familiar <span className="text-neutral-500 text-[11px] font-normal">(Opcional)</span>
            </label>
            <input
              type="text"
              value={beneficiaryName}
              onChange={(e) => setBeneficiaryName(e.target.value)}
              placeholder={`ej. Santiago (${relationship})`}
              className="w-full bg-neutral-950 border border-neutral-800 focus:border-amber-500 rounded-xl px-3 py-2 text-sm text-white placeholder-neutral-600 focus:outline-none transition"
            />
          </div>

          {/* Selección de Servicio */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              Servicio para el Familiar <span className="text-amber-400">*</span>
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

          {/* Modalidad de Facturación: Unificada vs Separada */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              Modalidad de Cobro
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setChargeMode('unificado')}
                className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 ${
                  chargeMode === 'unificado'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-sm'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Receipt className="w-4 h-4 text-amber-400" />
                  <span>Cuenta Unificada</span>
                </div>
                <p className="text-[10px] text-neutral-400">
                  Paga el titular ({parentAppointment.client.full_name}). Se cobra todo junto al final.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setChargeMode('separado')}
                className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 ${
                  chargeMode === 'separado'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-sm'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                  <span>Cobro Separado</span>
                </div>
                <p className="text-[10px] text-neutral-400">
                  El familiar paga de forma independiente (su propio Nequi o efectivo).
                </p>
              </button>
            </div>
          </div>

          {/* Opciones adicionales si el cobro es separado */}
          {chargeMode === 'separado' && (
            <div className="space-y-3 pt-1">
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
                  <span>Atender y cobrar luego</span>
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
                  <span>Cobrar de Inmediato</span>
                </button>
              </div>

              {mode === 'completada' && (
                <div className="p-3 rounded-xl bg-neutral-950 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-white">
                    <span>Cobro del Familiar:</span>
                    <span className="text-emerald-400">{formatCOP(servicePrice)}</span>
                  </div>

                  {/* Método */}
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

                  {/* Inputs Efectivo / Transferencias */}
                  {(paymentMethod === 'efectivo' || paymentMethod === 'mixto') && (
                    <input
                      type="number"
                      value={cashAmount || ''}
                      onChange={(e) => setCashAmount(Number(e.target.value) || 0)}
                      placeholder="Monto Efectivo"
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                    />
                  )}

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
                            className="flex-1 bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none"
                          />
                          {transfers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveTransfer(idx)}
                              className="p-1 text-neutral-500 hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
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
              disabled={isSubmitting || (chargeMode === 'separado' && mode === 'completada' && !isPaymentValid)}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-md bg-amber-500 hover:bg-amber-400 text-neutral-950 shadow-amber-500/20 disabled:opacity-50"
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Users className="w-4 h-4" />
                  <span>
                    {chargeMode === 'unificado'
                      ? `Sumar a la Parada (${formatCOP(servicePrice)})`
                      : mode === 'completada'
                      ? `Cobrar ${formatCOP(servicePrice)}`
                      : `Añadir Servicio`}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

