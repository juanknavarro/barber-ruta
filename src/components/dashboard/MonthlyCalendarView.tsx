'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  TrendingUp,
  DollarSign,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Navigation,
} from 'lucide-react';
import { AppointmentWithDetails } from '@/types/database';
import { getMonthAppointments } from '@/services/dashboard';
import { formatCOP } from '@/lib/utils';
import DayAppointmentsModal from './DayAppointmentsModal';

interface MonthlyCalendarViewProps {
  onSelectDateForRoute: (date: string) => void;
  initialYearMonth?: string; // YYYY-MM
  todayStr?: string; // YYYY-MM-DD
  barberId?: string | null;
}

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export default function MonthlyCalendarView({
  onSelectDateForRoute,
  initialYearMonth,
  todayStr = '2026-11-03',
  barberId,
}: MonthlyCalendarViewProps) {
  const [currentYearMonth, setCurrentYearMonth] = useState<string>(
    initialYearMonth || todayStr.slice(0, 7)
  );
  const [appointments, setAppointments] = useState<AppointmentWithDetails[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedModalDate, setSelectedModalDate] = useState<string | null>(null);

  // Parse current year & month
  const [currentYear, currentMonthNumber] = useMemo(() => {
    const [yStr, mStr] = currentYearMonth.split('-');
    return [parseInt(yStr, 10), parseInt(mStr, 10)];
  }, [currentYearMonth]);

  // Fetch month appointments
  useEffect(() => {
    setIsLoading(true);
    getMonthAppointments(currentYearMonth, barberId)
      .then((data) => {
        setAppointments(data);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error('Error fetching month appointments:', err);
        setIsLoading(false);
      });
  }, [currentYearMonth, barberId]);

  // Month navigation
  const handlePrevMonth = () => {
    let nextMonth = currentMonthNumber - 1;
    let nextYear = currentYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    }
    setCurrentYearMonth(`${nextYear}-${String(nextMonth).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    let nextMonth = currentMonthNumber + 1;
    let nextYear = currentYear;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setCurrentYearMonth(`${nextYear}-${String(nextMonth).padStart(2, '0')}`);
  };

  const handleResetToCurrentMonth = () => {
    setCurrentYearMonth(todayStr.slice(0, 7));
  };

  // Group appointments by date
  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, AppointmentWithDetails[]>();
    for (const app of appointments) {
      const list = map.get(app.appointment_date) || [];
      list.push(app);
      map.set(app.appointment_date, list);
    }
    return map;
  }, [appointments]);

  // Monthly summary calculations
  const monthlyMetrics = useMemo(() => {
    let totalAppointments = appointments.length;
    let completedCount = 0;
    let pendingCount = 0;
    let projectedRev = 0;
    let realRevenue = 0;

    for (const a of appointments) {
      const price = Number(a.price || 0);
      if (a.status !== 'cancelada') {
        projectedRev += price;
      }
      if (a.status === 'completada') {
        completedCount++;
        realRevenue += price;
      } else if (a.status !== 'cancelada' && a.status !== 'no_asistio') {
        pendingCount++;
      }
    }

    return {
      totalAppointments,
      completedCount,
      pendingCount,
      projectedRev,
      realRevenue,
    };
  }, [appointments]);

  // Calendar cells generation (Mon to Sun)
  const calendarCells = useMemo(() => {
    // First day of current month (0: Sunday, 1: Monday ... 6: Saturday)
    const firstDayDate = new Date(currentYear, currentMonthNumber - 1, 1);
    const rawFirstDay = firstDayDate.getDay();
    // Normalize so Monday is 0, Sunday is 6
    const startDayOffset = rawFirstDay === 0 ? 6 : rawFirstDay - 1;

    // Days in current month
    const daysInMonth = new Date(currentYear, currentMonthNumber, 0).getDate();

    // Days in previous month
    const daysInPrevMonth = new Date(currentYear, currentMonthNumber - 1, 0).getDate();

    const cells: {
      dateString: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
    }[] = [];

    // 1. Previous month leading days
    const prevMonthNumber = currentMonthNumber === 1 ? 12 : currentMonthNumber - 1;
    const prevYear = currentMonthNumber === 1 ? currentYear - 1 : currentYear;
    for (let i = startDayOffset - 1; i >= 0; i--) {
      const day = daysInPrevMonth - i;
      const dateString = `${prevYear}-${String(prevMonthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({
        dateString,
        dayNumber: day,
        isCurrentMonth: false,
        isToday: dateString === todayStr,
      });
    }

    // 2. Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dateString = `${currentYear}-${String(currentMonthNumber).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({
        dateString,
        dayNumber: d,
        isCurrentMonth: true,
        isToday: dateString === todayStr,
      });
    }

    // 3. Next month trailing days (pad up to 35 or 42 cells)
    const nextMonthNumber = currentMonthNumber === 12 ? 1 : currentMonthNumber + 1;
    const nextYear = currentMonthNumber === 12 ? currentYear + 1 : currentYear;
    const totalSlots = cells.length > 35 ? 42 : 35;
    const remainingSlots = totalSlots - cells.length;
    for (let d = 1; d <= remainingSlots; d++) {
      const dateString = `${nextYear}-${String(nextMonthNumber).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({
        dateString,
        dayNumber: d,
        isCurrentMonth: false,
        isToday: dateString === todayStr,
      });
    }

    return cells;
  }, [currentYear, currentMonthNumber, todayStr]);

  const monthLabel = `${MONTH_NAMES_ES[currentMonthNumber - 1]} ${currentYear}`;
  const isCurrentMonthActive = currentYearMonth === todayStr.slice(0, 7);

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Month Navigation & Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-neutral-900/90 border border-neutral-800 rounded-3xl p-5 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-lg shadow-md">
            <Calendar className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-white capitalize flex items-center gap-2">
              {monthLabel}
              {isCurrentMonthActive && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-semibold font-sans normal-case">
                  Mes Actual
                </span>
              )}
            </h2>
            <p className="text-xs text-neutral-400">
              Proyección de citas y recaudos por día
            </p>
          </div>
        </div>

        {/* Navigation buttons */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          {!isCurrentMonthActive && (
            <button
              type="button"
              onClick={handleResetToCurrentMonth}
              className="px-3 py-1.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-xs font-semibold text-neutral-300 transition"
            >
              Ir a Hoy
            </button>
          )}

          <div className="flex items-center gap-1 bg-neutral-950 p-1 rounded-2xl border border-neutral-800">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 rounded-xl hover:bg-neutral-800 text-neutral-400 hover:text-white transition"
              title="Mes Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-neutral-300 px-1 font-mono min-w-[70px] text-center">
              {String(currentMonthNumber).padStart(2, '0')} / {currentYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 rounded-xl hover:bg-neutral-800 text-neutral-400 hover:text-white transition"
              title="Mes Siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Top Monthly Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-neutral-400 mb-1">
            <span className="text-xs font-medium">Total Citas</span>
            <Calendar className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-white">
            {monthlyMetrics.totalAppointments}
          </div>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            {monthlyMetrics.pendingCount} por atender
          </p>
        </div>

        <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-neutral-400 mb-1">
            <span className="text-xs font-medium">Atendidas</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-400">
            {monthlyMetrics.completedCount}
          </div>
          <p className="text-[11px] text-neutral-500 mt-0.5">Servicios cerrados</p>
        </div>

        <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-neutral-400 mb-1">
            <span className="text-xs font-medium">Proyección Total</span>
            <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-white truncate">
            {formatCOP(monthlyMetrics.projectedRev)}
          </div>
          <p className="text-[11px] text-neutral-500 mt-0.5">Tarifa estimada mes</p>
        </div>

        <div className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-neutral-400 mb-1">
            <span className="text-xs font-medium">Recaudado Real</span>
            <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-emerald-400 truncate">
            {formatCOP(monthlyMetrics.realRevenue)}
          </div>
          <p className="text-[11px] text-neutral-500 mt-0.5">Cobrado en caja</p>
        </div>
      </div>

      {/* Monthly Calendar Grid Container */}
      <div className="bg-neutral-900/90 border border-neutral-800 rounded-3xl p-3.5 sm:p-5 shadow-xl space-y-3">
        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-neutral-400 text-[11px] sm:text-xs font-bold border-b border-neutral-800/80 pb-2.5">
          {WEEKDAY_HEADERS.map((name) => (
            <div key={name} className="uppercase tracking-wider">
              {name}
            </div>
          ))}
        </div>

        {/* Calendar Grid Cells */}
        {isLoading ? (
          <div className="py-20 text-center text-neutral-400 space-y-2">
            <Navigation className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
            <p className="text-xs">Cargando proyección del calendario...</p>
          </div>
        ) : (
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {calendarCells.map((cell) => {
              const dayAppointments = appointmentsByDate.get(cell.dateString) || [];
              const hasAppointments = dayAppointments.length > 0;
              const hasCompleted = dayAppointments.some((a) => a.status === 'completada');
              const hasActive = dayAppointments.some(
                (a) => a.status === 'confirmada' || a.status === 'en_camino' || a.status === 'en_sitio'
              );
              const hasPending = dayAppointments.some((a) => a.status === 'pendiente' || a.status === 'alistando');
              const hasCancelledOrNoShow = dayAppointments.some(
                (a) => a.status === 'no_asistio' || a.status === 'cancelada'
              );

              return (
                <button
                  key={cell.dateString}
                  type="button"
                  onClick={() => setSelectedModalDate(cell.dateString)}
                  className={`min-h-[64px] sm:min-h-[82px] p-1.5 sm:p-2 rounded-2xl border text-left flex flex-col justify-between transition-all duration-200 relative group cursor-pointer ${
                    cell.isToday
                      ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/30'
                      : cell.isCurrentMonth
                      ? hasAppointments
                        ? 'border-neutral-700/80 bg-neutral-950/80 hover:border-amber-500/60 hover:bg-neutral-800/80'
                        : 'border-neutral-800/60 bg-neutral-950/40 hover:border-neutral-700'
                      : 'border-neutral-900 bg-neutral-950/20 opacity-35 hover:opacity-75'
                  }`}
                >
                  {/* Top: Day number + Today pill */}
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-xs sm:text-sm font-bold font-mono ${
                        cell.isToday
                          ? 'text-amber-400 font-black'
                          : cell.isCurrentMonth
                          ? 'text-neutral-200'
                          : 'text-neutral-500'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>

                    {cell.isToday && (
                      <span className="hidden sm:inline-block text-[9px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded-md bg-amber-500 text-neutral-950">
                        Hoy
                      </span>
                    )}

                    {hasAppointments && (
                      <span className="sm:hidden text-[9px] font-bold px-1 rounded-md bg-neutral-800 text-amber-400">
                        {dayAppointments.length}
                      </span>
                    )}
                  </div>

                  {/* Bottom: Status indicator dots + Count badge */}
                  {hasAppointments ? (
                    <div className="w-full space-y-1">
                      {/* Dots representation */}
                      <div className="flex items-center gap-1 flex-wrap">
                        {hasCompleted && (
                          <span
                            className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400"
                            title="Citas completadas"
                          />
                        )}
                        {hasActive && (
                          <span
                            className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-blue-400 animate-pulse"
                            title="Citas confirmadas / en ruta"
                          />
                        )}
                        {hasPending && (
                          <span
                            className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-amber-400"
                            title="Citas pendientes"
                          />
                        )}
                        {hasCancelledOrNoShow && (
                          <span
                            className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-rose-400"
                            title="Inasistencias / Canceladas"
                          />
                        )}
                      </div>

                      {/* Desktop count / total */}
                      <div className="hidden sm:flex items-center justify-between text-[10px] text-neutral-400 font-medium">
                        <span className="font-semibold text-neutral-300">
                          {dayAppointments.length} {dayAppointments.length === 1 ? 'cita' : 'citas'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="h-2" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Legend */}
        <div className="pt-3 border-t border-neutral-800/60 flex flex-wrap items-center justify-between text-[11px] text-neutral-400 gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              Atendida
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-400"></span>
              Confirmada / En Ruta
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              Pendiente
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-400"></span>
              Cancelada / Inasistencia
            </span>
          </div>

          <span className="text-[10px] text-neutral-500 italic">
            Toca cualquier día para inspeccionar el detalle
          </span>
        </div>
      </div>

      {/* Day Appointments Modal */}
      {selectedModalDate && (
        <DayAppointmentsModal
          isOpen={Boolean(selectedModalDate)}
          date={selectedModalDate}
          appointments={appointmentsByDate.get(selectedModalDate) || []}
          onClose={() => setSelectedModalDate(null)}
          onSelectDateForRoute={(date) => {
            setSelectedModalDate(null);
            onSelectDateForRoute(date);
          }}
        />
      )}
    </div>
  );
}

