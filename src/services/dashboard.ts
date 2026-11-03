import { supabase } from '@/lib/supabase/client';
import { AppointmentStatus, AppointmentWithDetails, Client, PaymentMethod, TransferItem } from '@/types/database';

export interface DayStats {
  total: number;
  completed: number;
  totalTravelMinutes: number;
  projectedRevenue: number;
  noShows: number;
}

export interface ClientWithStats extends Client {
  daysSinceLastVisit: number | null;
  needsRecovery: boolean;
  totalSpent: number;
}

export interface FinancialReport {
  totalRevenue: number;
  cashRevenue: number;
  transferRevenue: number;
  totalLostMoney: number;
  completedAppointmentsCount: number;
  lostAppointmentsCount: number;
  lostHours: number;
  serviceRanking: {
    serviceName: string;
    count: number;
    totalAmount: number;
  }[];
}

export interface CompleteAppointmentPayment {
  payment_method: PaymentMethod;
  cash_amount: number;
  transfer_amount: number;
  transfer_breakdown?: TransferItem[];
}

/**
 * Fetches appointments for a specific date with client and service details
 */
export async function getAppointmentsByDate(date: string): Promise<AppointmentWithDetails[]> {
  try {
    const { data, error } = await (supabase.from('appointments') as any)
      .select(`
        *,
        client:client_id (*),
        service:service_id (*)
      `)
      .eq('appointment_date', date)
      .order('start_time', { ascending: true });

    if (error) {
      console.error('[getAppointmentsByDate] Error:', error.message);
      return [];
    }

    return (data as unknown as AppointmentWithDetails[]) || [];
  } catch (err) {
    console.error('[getAppointmentsByDate] Exception:', err);
    return [];
  }
}

/**
 * Updates status and optional coordinates for an appointment
 */
export async function updateAppointmentStatus(
  id: string,
  status: AppointmentStatus,
  coords?: { lat: number; lng: number }
): Promise<boolean> {
  try {
    const payload: any = { status };
    if (coords) {
      payload.barber_current_lat = coords.lat;
      payload.barber_current_lng = coords.lng;
    }

    const { error } = await (supabase.from('appointments') as any)
      .update(payload)
      .eq('id', id);

    if (error) {
      console.error('[updateAppointmentStatus] Error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[updateAppointmentStatus] Exception:', err);
    return false;
  }
}

/**
 * Marks appointment as 'completada' with payment method breakdown and updates client statistics
 */
export async function completeAppointment(
  appointmentId: string,
  clientId: string,
  paymentDetails?: CompleteAppointmentPayment
): Promise<boolean> {
  try {
    const nowIso = new Date().toISOString();

    const updatePayload: any = { status: 'completada' };
    if (paymentDetails) {
      updatePayload.payment_method = paymentDetails.payment_method;
      updatePayload.cash_amount = paymentDetails.cash_amount;
      updatePayload.transfer_amount = paymentDetails.transfer_amount;
      if (paymentDetails.transfer_breakdown !== undefined) {
        updatePayload.transfer_breakdown = paymentDetails.transfer_breakdown;
      }
    }

    // 1. Mark appointment completed with payment info
    let { error: appErr } = await (supabase.from('appointments') as any)
      .update(updatePayload)
      .eq('id', appointmentId);

    // Fallback if 'transfer_breakdown' or other optional payment columns do not exist yet in schema cache
    if (appErr && appErr.message && (appErr.message.includes('transfer_breakdown') || appErr.message.includes('column') || appErr.message.includes('schema cache'))) {
      delete updatePayload.transfer_breakdown;
      const retry = await (supabase.from('appointments') as any)
        .update(updatePayload)
        .eq('id', appointmentId);
      appErr = retry.error;

      // Ultimate fallback: mark status completed if custom schema fields are missing
      if (appErr && appErr.message && (appErr.message.includes('column') || appErr.message.includes('schema cache'))) {
        const minimalRetry = await (supabase.from('appointments') as any)
          .update({ status: 'completada' })
          .eq('id', appointmentId);
        appErr = minimalRetry.error;
      }
    }

    if (appErr) throw appErr;

    // 2. Fetch current client visits
    const { data: client } = await (supabase.from('clients') as any)
      .select('total_visits')
      .eq('id', clientId)
      .single();

    const currentVisits = client?.total_visits || 0;

    // 3. Update client total_visits and last_visit_date
    await (supabase.from('clients') as any)
      .update({
        total_visits: currentVisits + 1,
        last_visit_date: nowIso,
      })
      .eq('id', clientId);

    return true;
  } catch (err) {
    console.error('[completeAppointment] Error:', err);
    return false;
  }
}

/**
 * Marks appointment as 'no_asistio' and penalizes client's no_shows counter
 */
export async function markNoShowAppointment(appointmentId: string, clientId: string): Promise<boolean> {
  try {
    const { error: appErr } = await (supabase.from('appointments') as any)
      .update({ status: 'no_asistio' })
      .eq('id', appointmentId);

    if (appErr) throw appErr;

    const { data: client } = await (supabase.from('clients') as any)
      .select('no_shows')
      .eq('id', clientId)
      .single();

    const currentNoShows = client?.no_shows || 0;

    await (supabase.from('clients') as any)
      .update({
        no_shows: currentNoShows + 1,
      })
      .eq('id', clientId);

    return true;
  } catch (err) {
    console.error('[markNoShowAppointment] Error:', err);
    return false;
  }
}

/**
 * Marks appointment as notified via WhatsApp
 */
export async function markWhatsAppNotified(id: string): Promise<boolean> {
  try {
    const { error } = await (supabase.from('appointments') as any)
      .update({ whatsapp_notified: true })
      .eq('id', id);

    return !error;
  } catch (err) {
    console.error('[markWhatsAppNotified] Error:', err);
    return false;
  }
}

/**
 * Cancels an appointment, recording the cancellation reason
 */
export async function cancelAppointment(
  appointmentId: string,
  reason: string
): Promise<boolean> {
  try {
    const payload: any = {
      status: 'cancelada',
      cancellation_reason: reason || 'Cancelada por el barbero',
      notes: reason ? `Cancelada: ${reason}` : 'Cancelada',
    };

    const { error } = await (supabase.from('appointments') as any)
      .update(payload)
      .eq('id', appointmentId);

    if (error) {
      console.error('[cancelAppointment] Error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[cancelAppointment] Exception:', err);
    return false;
  }
}

/**
 * Reschedules an appointment to a new date and time, updating duration and resetting status
 */
export async function rescheduleAppointment(
  appointmentId: string,
  newDate: string,
  newStartTime: string,
  durationMinutes: number
): Promise<boolean> {
  try {
    const [hStr, mStr] = newStartTime.split(':');
    const h = parseInt(hStr, 10) || 0;
    const m = parseInt(mStr, 10) || 0;
    const totalStartMin = h * 60 + m;
    const totalEndMin = totalStartMin + (durationMinutes || 45);
    const endH = Math.floor(totalEndMin / 60) % 24;
    const endM = totalEndMin % 60;
    const endTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:00`;
    const startTimeFormatted = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;

    const { error } = await (supabase.from('appointments') as any)
      .update({
        appointment_date: newDate,
        start_time: startTimeFormatted,
        end_time: endTime,
        status: 'confirmada',
      })
      .eq('id', appointmentId);

    if (error) {
      console.error('[rescheduleAppointment] Error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[rescheduleAppointment] Exception:', err);
    return false;
  }
}

/**
 * Fetches all clients with recovery stats (days since last visit)
 */
export async function getClientsWithStats(searchTerm?: string): Promise<ClientWithStats[]> {
  try {
    let query = supabase.from('clients').select('*');

    if (searchTerm && searchTerm.trim()) {
      const term = searchTerm.trim();
      query = query.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%`);
    }

    const { data: clientsData, error } = await (query as any).order('created_at', { ascending: false });

    if (error || !clientsData) return [];

    // Also get all completed appointments to calculate total revenue per client
    const { data: completedApps } = await (supabase.from('appointments') as any)
      .select('client_id, price')
      .eq('status', 'completada');

    const spendMap = new Map<string, number>();
    if (completedApps) {
      for (const app of completedApps as any[]) {
        const current = spendMap.get(app.client_id) || 0;
        spendMap.set(app.client_id, current + Number(app.price || 0));
      }
    }

    const now = new Date();

    return (clientsData as any[]).map((c: any) => {
      let daysSince: number | null = null;
      if (c.last_visit_date) {
        const lastDate = new Date(c.last_visit_date);
        const diffMs = now.getTime() - lastDate.getTime();
        daysSince = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      }

      // Needs recovery if inactive > 30 days or never returned after first visit
      const needsRecovery = daysSince !== null ? daysSince >= 30 : (c.total_visits || 0) > 0;

      return {
        ...c,
        daysSinceLastVisit: daysSince,
        needsRecovery,
        totalSpent: spendMap.get(c.id) || 0,
      } as ClientWithStats;
    });
  } catch (err) {
    console.error('[getClientsWithStats] Error:', err);
    return [];
  }
}

/**
 * Calculates monthly financial report: total revenue, cash vs transfer split, and lost money
 */
export async function getMonthFinancialReport(yearMonth: string): Promise<FinancialReport> {
  // yearMonth format: "YYYY-MM"
  try {
    const startDate = `${yearMonth}-01`;
    // Approximate end of month
    const endDate = `${yearMonth}-31`;

    const { data: appointments, error } = await (supabase.from('appointments') as any)
      .select(`
        id,
        price,
        status,
        payment_method,
        cash_amount,
        transfer_amount,
        service:service_id (name, duration_minutes)
      `)
      .gte('appointment_date', startDate)
      .lte('appointment_date', endDate);

    if (error || !appointments) {
      return {
        totalRevenue: 0,
        cashRevenue: 0,
        transferRevenue: 0,
        totalLostMoney: 0,
        completedAppointmentsCount: 0,
        lostAppointmentsCount: 0,
        lostHours: 0,
        serviceRanking: [],
      };
    }

    let totalRevenue = 0;
    let cashRevenue = 0;
    let transferRevenue = 0;
    let totalLostMoney = 0;
    let completedCount = 0;
    let lostCount = 0;
    let lostMinutes = 0;

    const rankingMap = new Map<string, { count: number; totalAmount: number }>();

    for (const app of appointments as any[]) {
      const price = Number(app.price || 0);
      const serviceName = app.service?.name || 'Servicio';
      const duration = Number(app.service?.duration_minutes || 45);

      if (app.status === 'completada') {
        totalRevenue += price;
        completedCount++;

        // Payment method breakdown
        const method = app.payment_method as PaymentMethod | undefined;
        const cashVal = Number(app.cash_amount ?? 0);
        const transferVal = Number(app.transfer_amount ?? 0);

        if (method === 'efectivo') {
          cashRevenue += cashVal > 0 ? cashVal : price;
        } else if (method === 'transferencia') {
          transferRevenue += transferVal > 0 ? transferVal : price;
        } else if (method === 'mixto') {
          cashRevenue += cashVal;
          transferRevenue += transferVal;
        } else {
          // Default fallback to cash if no method was explicitly set
          cashRevenue += price;
        }

        const current = rankingMap.get(serviceName) || { count: 0, totalAmount: 0 };
        rankingMap.set(serviceName, {
          count: current.count + 1,
          totalAmount: current.totalAmount + price,
        });
      } else if (app.status === 'no_asistio' || app.status === 'cancelada') {
        totalLostMoney += price;
        lostCount++;
        lostMinutes += duration;
      }
    }

    const serviceRanking = Array.from(rankingMap.entries())
      .map(([serviceName, data]) => ({
        serviceName,
        count: data.count,
        totalAmount: data.totalAmount,
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    return {
      totalRevenue,
      cashRevenue,
      transferRevenue,
      totalLostMoney,
      completedAppointmentsCount: completedCount,
      lostAppointmentsCount: lostCount,
      lostHours: Number((lostMinutes / 60).toFixed(1)),
      serviceRanking,
    };
  } catch (err) {
    console.error('[getMonthFinancialReport] Error:', err);
    return {
      totalRevenue: 0,
      cashRevenue: 0,
      transferRevenue: 0,
      totalLostMoney: 0,
      completedAppointmentsCount: 0,
      lostAppointmentsCount: 0,
      lostHours: 0,
      serviceRanking: [],
    };
  }
}

/**
 * Fetches all appointments for a full month (yearMonth: "YYYY-MM")
 * with client and service details, ordered by date and start_time.
 */
export async function getMonthAppointments(yearMonth: string): Promise<AppointmentWithDetails[]> {
  try {
    const [yearStr, monthStr] = yearMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const lastDayNumber = new Date(year, month, 0).getDate();
    const startDate = `${yearMonth}-01`;
    const endDate = `${yearMonth}-${String(lastDayNumber).padStart(2, '0')}`;

    const { data, error } = await (supabase.from('appointments') as any)
      .select(`
        *,
        client:client_id (*),
        service:service_id (*)
      `)
      .gte('appointment_date', startDate)
      .lte('appointment_date', endDate)
      .order('appointment_date', { ascending: true })
      .order('start_time', { ascending: true });

    if (error) {
      console.error('[getMonthAppointments] Error:', error.message);
      return [];
    }

    return (data as unknown as AppointmentWithDetails[]) || [];
  } catch (err) {
    console.error('[getMonthAppointments] Exception:', err);
    return [];
  }
}
