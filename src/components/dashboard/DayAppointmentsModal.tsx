'use client';

import React from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  MessageSquare,
  Navigation,
  Scissors,
  X,
  User,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { AppointmentWithDetails } from '@/types/database';
import { formatCOP, formatTravelTime } from '@/lib/utils';

interface DayAppointmentsModalProps {
  isOpen: boolean;
  date: string; // YYYY-MM-DD
  appointments: AppointmentWithDetails[];
  onClose: () => void;
  onSelectDateForRoute: (date: string) => void;
}

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const DAYS_NAMES_ES = [
  'Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'
];

export default function DayAppointmentsModal({
  isOpen,
  date,
  appointments,
  onClose,
  onSelectDateForRoute,
}: DayAppointmentsModalProps) {
  if (!isOpen || !date) return null;

  // Format readable date (avoiding UTC timezone shift)
  const [y, m, d] = date.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const dayOfWeek = DAYS_NAMES_ES[dateObj.getDay()];
  const monthName = MONTH_NAMES_ES[dateObj.getMonth()];
  const formattedDate = `${dayOfWeek}, ${d} de ${monthName} de ${y}`;

  // Totals for this date
  const totalAppointments = appointments.length;
  const completedCount = appointments.filter((a) => a.status === 'completada').length;
  const totalRevenue = appointments
    .filter((a) => a.status === 'completada')
    .reduce((sum, a) => sum + Number(a.price || 0), 0);
  const projectedRevenue = appointments
    .filter((a) => a.status !== 'cancelada')
    .reduce((sum, a) => sum + Number(a.price || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="w-full sm:max-w-xl max-h-[88vh] bg-neutral-900 border border-neutral-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-scaleUp">
        {/* Header */}
        <div className="p-5 border-b border-neutral-800 flex items-center justify-between gap-3 bg-neutral-900/90 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-lg shadow-md">
              <Calendar className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white capitalize">
                {formattedDate}
              </h3>
              <p className="text-[11px] text-neutral-400">
                {totalAppointments} {totalAppointments === 1 ? 'cita agendada' : 'citas agendadas'}
                {completedCount > 0 && ` • ${completedCount} atendida${completedCount === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-2 rounded-xl hover:bg-neutral-800 transition"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Financial preview banner */}
        <div className="px-5 py-3 bg-neutral-950/90 border-b border-neutral-800/80 flex items-center justify-between text-xs">
          <div>
            <span className="text-neutral-500 text-[10px] uppercase font-bold tracking-wider block">
              Proyección del Día
            </span>
            <span className="font-extrabold text-white text-sm">
              {formatCOP(projectedRevenue)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-neutral-500 text-[10px] uppercase font-bold tracking-wider block">
              Recaudado Real
            </span>
            <span className="font-extrabold text-emerald-400 text-sm">
              {formatCOP(totalRevenue)}
            </span>
          </div>
        </div>

        {/* Appointments List */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1 scrollbar-thin scrollbar-thumb-neutral-800">
          {appointments.length === 0 ? (
            <div className="py-12 text-center text-neutral-500 space-y-2">
              <Calendar className="w-10 h-10 text-neutral-700 mx-auto" />
              <p className="text-sm font-semibold text-neutral-400">
                No hay citas agendadas para esta fecha
              </p>
              <p className="text-xs text-neutral-600">
                El barbero no tiene traslados programados en esta jornada.
              </p>
            </div>
          ) : (
            appointments.map((app, idx) => {
              const isCompleted = app.status === 'completada';
              const isCancelled = app.status === 'cancelada';
              const isNoShow = app.status === 'no_asistio';

              return (
                <div
                  key={app.id}
                  className={`p-4 rounded-2xl border transition space-y-3 ${
                    isCompleted
                      ? 'bg-neutral-950/60 border-emerald-500/30'
                      : isCancelled
                      ? 'bg-neutral-950/40 border-neutral-800 opacity-60'
                      : isNoShow
                      ? 'bg-neutral-950/40 border-rose-500/30 opacity-70'
                      : 'bg-neutral-950/90 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  {/* Top Bar: Order, Time, Status */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 text-xs font-bold flex items-center justify-center">
                        #{idx + 1}
                      </span>
                      <span className="text-xs font-bold text-white flex items-center gap-1 font-mono">
                        <Clock className="w-3.5 h-3.5 text-neutral-400" />
                        {app.start_time.slice(0, 5)} - {app.end_time.slice(0, 5)}
                      </span>
                      <span className="text-[10px] text-blue-400 font-mono">
                        ~{formatTravelTime(app.travel_time_minutes)}
                      </span>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider border ${
                        isCompleted
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : isCancelled
                          ? 'bg-neutral-800 text-neutral-400 border-neutral-700'
                          : isNoShow
                          ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                          : app.status === 'en_camino'
                          ? 'bg-blue-500/10 text-blue-400 border-blue-500/20 animate-pulse'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                      }`}
                    >
                      {app.status === 'cancelada' ? 'Cancelada' : app.status}
                    </span>
                  </div>

                  {/* Client & Address Info */}
                  <div className="text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-neutral-400" />
                        {app.client.full_name}
                      </span>
                      <span className="font-mono text-neutral-400 text-[11px]">
                        {app.client.phone}
                      </span>
                    </div>

                    <div className="text-neutral-400 flex items-start gap-1 text-[11px]">
                      <MapPin className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                      <span className="truncate">{app.client.address_text}</span>
                    </div>
                  </div>

                  {/* Service & Price */}
                  <div className="flex items-center justify-between pt-2 border-t border-neutral-800/80 text-xs">
                    <div className="flex items-center gap-1.5 text-neutral-300">
                      <Scissors className="w-3 h-3 text-amber-400" />
                      <span>{app.service.name}</span>
                      <span className="text-neutral-500 text-[10px]">
                        ({app.service.duration_minutes}m)
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-bold text-emerald-400 text-sm">
                        {formatCOP(app.price)}
                      </span>

                      {/* WhatsApp shortcut */}
                      <a
                        href={`https://wa.me/57${app.client.phone.slice(-10)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 transition"
                        title="Chat WhatsApp"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-900 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 transition"
          >
            Cerrar
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectDateForRoute(date);
            }}
            className="py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs flex items-center gap-2 transition shadow-lg shadow-amber-500/20"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Ver Ruta de este Día</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

