import { supabase } from '@/lib/supabase/client';
import { AppointmentStatus, AppointmentWithDetails, Client, PaymentMethod, ServiceMode, TransferItem } from '@/types/database';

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

export interface BankRevenueItem {
  bankId: string;
  bankLabel: string;
  totalAmount: number;
  count: number;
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
  bankBreakdown: BankRevenueItem[];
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
export async function getAppointmentsByDate(
  date: string,
  barberId?: string | null
): Promise<AppointmentWithDetails[]> {
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    let query = (supabase.from('appointments') as any)
      .select(`
        *,
        client:client_id (*),
        service:service_id (*)
      `)
      .eq('appointment_date', date);

    if (validBarberId) {
      query = query.eq('barber_id', validBarberId);
    }

    const { data, error } = await query.order('start_time', { ascending: true });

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
export async function getClientsWithStats(
  searchTerm?: string,
  barberId?: string | null
): Promise<ClientWithStats[]> {
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    let query = supabase.from('clients').select('*');

    if (validBarberId) {
      query = (query as any).eq('barber_id', validBarberId);
    }

    if (searchTerm && searchTerm.trim()) {
      const term = searchTerm.trim();
      query = query.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%`);
    }

    const { data: clientsData, error } = await (query as any).order('created_at', { ascending: false });

    if (error || !clientsData) return [];

    // Also get all completed appointments to calculate total revenue per client
    let appsQuery = (supabase.from('appointments') as any)
      .select('client_id, price')
      .eq('status', 'completada');
    if (validBarberId) {
      appsQuery = appsQuery.eq('barber_id', validBarberId);
    }
    const { data: completedApps } = await appsQuery;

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

export const BANK_DISPLAY_NAMES: Record<string, string> = {
  nequi: 'Nequi',
  bancolombia: 'Bancolombia',
  daviplata: 'Daviplata',
  bbva: 'BBVA',
  movii: 'Movii',
  otro: 'Otros Bancos / QR',
};

/**
 * Calculates monthly financial report: total revenue, cash vs transfer split, bank breakdown, and lost money
 */
export async function getMonthFinancialReport(
  yearMonth: string,
  barberId?: string | null
): Promise<FinancialReport> {
  // yearMonth format: "YYYY-MM"
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    const [yearStr, monthStr] = yearMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const lastDayNumber = new Date(year, month, 0).getDate();
    const startDate = `${yearMonth}-01`;
    const endDate = `${yearMonth}-${String(lastDayNumber).padStart(2, '0')}`;

    let appointments: any[] | null = null;
    let error: any = null;

    // Try full select with transfer_breakdown and notes
    let baseQuery = (supabase.from('appointments') as any)
      .select(`
        id,
        price,
        status,
        payment_method,
        cash_amount,
        transfer_amount,
        transfer_breakdown,
        notes,
        service:service_id (name, duration_minutes)
      `)
      .gte('appointment_date', startDate)
      .lte('appointment_date', endDate);
    if (validBarberId) {
      baseQuery = baseQuery.eq('barber_id', validBarberId);
    }
    const res = await baseQuery;

    if (res.error && res.error.message?.includes('transfer_breakdown')) {
      // Graceful fallback if column is absent
      let fallbackQuery = (supabase.from('appointments') as any)
        .select(`
          id,
          price,
          status,
          payment_method,
          cash_amount,
          transfer_amount,
          notes,
          service:service_id (name, duration_minutes)
        `)
        .gte('appointment_date', startDate)
        .lte('appointment_date', endDate);
      if (validBarberId) {
        fallbackQuery = fallbackQuery.eq('barber_id', validBarberId);
      }
      const fallbackRes = await fallbackQuery;
      appointments = fallbackRes.data;
      error = fallbackRes.error;
    } else {
      appointments = res.data;
      error = res.error;
    }

    if (error || !appointments) {
      if (error) {
        console.error('[getMonthFinancialReport] Supabase query error:', error.message || error);
      }
      return {
        totalRevenue: 0,
        cashRevenue: 0,
        transferRevenue: 0,
        totalLostMoney: 0,
        completedAppointmentsCount: 0,
        lostAppointmentsCount: 0,
        lostHours: 0,
        serviceRanking: [],
        bankBreakdown: [],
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
    const bankMap = new Map<string, { totalAmount: number; count: number }>();

    for (const app of appointments as any[]) {
      const price = Number(app.price || 0);
      const serviceName = app.service?.name || 'Servicio';
      const duration = Number(app.service?.duration_minutes || 45);

      if (app.status === 'completada') {
        totalRevenue += price;
        completedCount++;

        // Service ranking tracks all completed services individually
        const currentService = rankingMap.get(serviceName) || { count: 0, totalAmount: 0 };
        rankingMap.set(serviceName, {
          count: currentService.count + 1,
          totalAmount: currentService.totalAmount + price,
        });

        // Check if this appointment is an in-situ unified family child appointment
        // whose payment was already included in the host/primary appointment's total.
        const isUnifiedChild = Boolean(app.notes?.includes('[UNIFIED_BILL]'));

        if (!isUnifiedChild) {
          const method = app.payment_method as PaymentMethod | undefined;
          const hasExplicitAmounts = app.cash_amount !== null && app.cash_amount !== undefined;
          const cashVal = Number(app.cash_amount ?? 0);
          const transferVal = Number(app.transfer_amount ?? 0);

          if (hasExplicitAmounts) {
            cashRevenue += cashVal;
            transferRevenue += transferVal;
          } else {
            // Fallback for legacy appointments created before explicit cash/transfer amount columns
            if (method === 'transferencia') {
              transferRevenue += price;
            } else if (method === 'mixto') {
              const half = Math.floor(price / 2);
              cashRevenue += half;
              transferRevenue += price - half;
            } else {
              cashRevenue += price;
            }
          }

          // Accumulate digital banks from transfer_breakdown
          let breakdowns: any[] = [];
          if (Array.isArray(app.transfer_breakdown)) {
            breakdowns = app.transfer_breakdown;
          } else if (typeof app.transfer_breakdown === 'string') {
            try {
              breakdowns = JSON.parse(app.transfer_breakdown);
            } catch {
              breakdowns = [];
            }
          }

          if (breakdowns.length > 0) {
            for (const item of breakdowns) {
              const bId = String(item.bank || 'otro').toLowerCase();
              const amt = Number(item.amount || 0);
              if (amt > 0) {
                const current = bankMap.get(bId) || { totalAmount: 0, count: 0 };
                bankMap.set(bId, {
                  totalAmount: current.totalAmount + amt,
                  count: current.count + 1,
                });
              }
            }
          } else if (transferVal > 0) {
            // If transfer_amount was saved without a detailed breakdown (e.g. single transfer)
            const bId = 'nequi';
            const current = bankMap.get(bId) || { totalAmount: 0, count: 0 };
            bankMap.set(bId, {
              totalAmount: current.totalAmount + transferVal,
              count: current.count + 1,
            });
          }
        }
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

    const bankBreakdown: BankRevenueItem[] = Array.from(bankMap.entries())
      .map(([bankId, data]) => ({
        bankId,
        bankLabel: BANK_DISPLAY_NAMES[bankId] || (bankId.charAt(0).toUpperCase() + bankId.slice(1)),
        totalAmount: data.totalAmount,
        count: data.count,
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
      bankBreakdown,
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
      bankBreakdown: [],
    };
  }
}

/**
 * Fetches all appointments for a full month (yearMonth: "YYYY-MM")
 * with client and service details, ordered by date and start_time.
 */
export async function getMonthAppointments(
  yearMonth: string,
  barberId?: string | null
): Promise<AppointmentWithDetails[]> {
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    const [yearStr, monthStr] = yearMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const lastDayNumber = new Date(year, month, 0).getDate();
    const startDate = `${yearMonth}-01`;
    const endDate = `${yearMonth}-${String(lastDayNumber).padStart(2, '0')}`;

    let query = (supabase.from('appointments') as any)
      .select(`
        *,
        client:client_id (*),
        service:service_id (*)
      `)
      .gte('appointment_date', startDate)
      .lte('appointment_date', endDate);

    if (validBarberId) {
      query = query.eq('barber_id', validBarberId);
    }

    const { data, error } = await query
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

export interface CreateWalkInInput {
  clientName: string;
  phone?: string;
  serviceId: string;
  price: number;
  durationMinutes: number;
  mode: 'en_sitio' | 'completada';
  serviceMode?: ServiceMode;
  barberId?: string | null;
  gpsCoords?: { lat: number; lng: number } | null;
  paymentDetails?: {
    payment_method: PaymentMethod;
    cash_amount: number;
    transfer_amount: number;
    transfer_breakdown?: TransferItem[];
  };
  notes?: string;
}

export interface CreateWalkInResult {
  success: boolean;
  appointment?: AppointmentWithDetails;
  error?: string;
}

function generateWalkInTrackingToken(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let token = 'BR-W';
  for (let i = 0; i < 5; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

function getLocalTimes(durationMinutes: number) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const dateStr = `${y}-${m}-${d}`;

  const h = now.getHours();
  const min = now.getMinutes();
  const startTime = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`;

  const totalEndMin = h * 60 + min + (durationMinutes || 45);
  const endH = Math.floor(totalEndMin / 60) % 24;
  const endM = totalEndMin % 60;
  const endTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:00`;

  return { dateStr, startTime, endTime };
}

/**
 * Creates an express walk-in appointment directly from the barber dashboard.
 * Supports anonymous clients with unique pseudo-identifiers, captures current GPS coords,
 * sets travel time to 0, and allows starting 'en_sitio' or closing immediately as 'completada'.
 */
export async function createWalkInAppointment(input: CreateWalkInInput): Promise<CreateWalkInResult> {
  try {
    const nowIso = new Date().toISOString();
    const { dateStr, startTime, endTime } = getLocalTimes(input.durationMinutes || 45);

    const effectiveServiceMode: ServiceMode = input.serviceMode || 'domicilio';
    const validBarberId =
      input.barberId && input.barberId !== 'default-admin-01' ? input.barberId : null;

    // 1. Resolve coordinates & address
    let lat = input.gpsCoords?.lat ?? 8.7509;
    let lng = input.gpsCoords?.lng ?? -75.8814;
    let walkInAddress = effectiveServiceMode === 'local' ? 'Atención en el local / Walk-in' : 'Atención en sitio / Walk-in';

    if (effectiveServiceMode === 'local' || !input.gpsCoords) {
      try {
        let cfgQuery = (supabase.from('barber_config') as any)
          .select('base_address, base_lat, base_lng');
        if (validBarberId) {
          cfgQuery = cfgQuery.eq('barber_id', validBarberId);
        }
        const { data: config } = await cfgQuery.limit(1).maybeSingle();
        if (config?.base_lat && config?.base_lng) {
          lat = Number(config.base_lat);
          lng = Number(config.base_lng);
        }
        if (effectiveServiceMode === 'local' && config?.base_address) {
          walkInAddress = config.base_address;
        }
      } catch {
        // use fallback coordinates
      }
    }

    // 2. Client resolution (By phone or anonymous walk-in)
    let clientId: string;
    const trimmedPhone = input.phone ? input.phone.replace(/\D/g, '') : '';
    const hasValidPhone = trimmedPhone.length >= 7;

    if (hasValidPhone) {
      const searchPhone = trimmedPhone.length >= 10 ? trimmedPhone.slice(-10) : trimmedPhone;
      let existingQuery = (supabase.from('clients') as any)
        .select('*')
        .or(`phone.eq.${searchPhone},phone.eq.+57${searchPhone}`);
      if (validBarberId) {
        existingQuery = existingQuery.eq('barber_id', validBarberId);
      }
      const { data: existingClient } = await existingQuery.limit(1).maybeSingle();

      if (existingClient) {
        clientId = existingClient.id;
        await (supabase.from('clients') as any)
          .update({
            total_visits: (existingClient.total_visits || 0) + 1,
            last_visit_date: nowIso,
            lat,
            lng,
          })
          .eq('id', clientId);
      } else {
        const clientInsert: Record<string, any> = {
          phone: searchPhone,
          full_name: input.clientName.trim() || 'Cliente Espontáneo',
          address_text: walkInAddress,
          lat,
          lng,
          total_visits: 1,
          no_shows: 0,
          last_visit_date: nowIso,
        };
        if (validBarberId) clientInsert.barber_id = validBarberId;

        const { data: newClient, error: clientErr } = await (supabase.from('clients') as any)
          .insert(clientInsert)
          .select()
          .single();

        if (clientErr || !newClient) {
          throw new Error(clientErr?.message || 'Error al registrar cliente');
        }
        clientId = newClient.id;
      }
    } else {
      // Anonymous / walk-in without phone: generate uncollidable pseudo-phone
      const pseudoPhone = `ESP-${Date.now().toString().slice(-8)}`;
      const anonInsert: Record<string, any> = {
        phone: pseudoPhone,
        full_name: input.clientName.trim() || 'Cliente Espontáneo',
        address_text: walkInAddress,
        lat,
        lng,
        total_visits: 1,
        no_shows: 0,
        last_visit_date: nowIso,
      };
      if (validBarberId) anonInsert.barber_id = validBarberId;

      const { data: newClient, error: clientErr } = await (supabase.from('clients') as any)
        .insert(anonInsert)
        .select()
        .single();

      if (clientErr || !newClient) {
        throw new Error(clientErr?.message || 'Error al crear cliente walk-in');
      }
      clientId = newClient.id;
    }

    // 3. Prepare appointment payload
    const token = generateWalkInTrackingToken();
    const isCompleted = input.mode === 'completada';

    const appointmentPayload: any = {
      tracking_token: token,
      client_id: clientId,
      service_id: input.serviceId,
      appointment_date: dateStr,
      start_time: startTime,
      end_time: endTime,
      travel_time_minutes: 0,
      service_mode: effectiveServiceMode,
      price: input.price,
      status: isCompleted ? 'completada' : 'en_sitio',
      whatsapp_notified: false,
      notes: input.notes ? `[Walk-in] ${input.notes}` : '[Walk-in] Atención en sitio',
    };
    if (validBarberId) {
      appointmentPayload.barber_id = validBarberId;
    }

    if (isCompleted && input.paymentDetails) {
      appointmentPayload.payment_method = input.paymentDetails.payment_method;
      appointmentPayload.cash_amount = input.paymentDetails.cash_amount;
      appointmentPayload.transfer_amount = input.paymentDetails.transfer_amount;
      appointmentPayload.transfer_breakdown = input.paymentDetails.transfer_breakdown || [];
    }

    // 4. Insert appointment with fallback resilience
    let { data: createdApp, error: appErr } = await (supabase.from('appointments') as any)
      .insert(appointmentPayload)
      .select(`
        *,
        client:client_id (*),
        service:service_id (*)
      `)
      .single();

    if (
      appErr &&
      appErr.message &&
      (appErr.message.includes('transfer_breakdown') ||
        appErr.message.includes('column') ||
        appErr.message.includes('schema cache'))
    ) {
      delete appointmentPayload.transfer_breakdown;
      const retry = await (supabase.from('appointments') as any)
        .insert(appointmentPayload)
        .select(`
          *,
          client:client_id (*),
          service:service_id (*)
        `)
        .single();
      createdApp = retry.data;
      appErr = retry.error;
    }

    if (appErr || !createdApp) {
      throw new Error(appErr?.message || 'Error al registrar la cita walk-in');
    }

    return {
      success: true,
      appointment: createdApp as AppointmentWithDetails,
    };
  } catch (err: any) {
    console.error('[createWalkInAppointment] Exception:', err);
    return {
      success: false,
      error: err.message || 'Error inesperado al crear servicio walk-in.',
    };
  }
}

export interface CreateFamilyServiceInput {
  parentAppointmentId: string;
  beneficiaryName: string;
  relationship: string;
  serviceId: string;
  price: number;
  durationMinutes: number;
  chargeMode: 'unificado' | 'separado';
  mode: 'en_sitio' | 'completada';
  paymentDetails?: {
    payment_method: PaymentMethod;
    cash_amount: number;
    transfer_amount: number;
    transfer_breakdown?: TransferItem[];
  };
  notes?: string;
}

export interface CreateFamilyServiceResult {
  success: boolean;
  appointment?: AppointmentWithDetails;
  error?: string;
}

/**
 * Creates an in-situ family or additional service at the same physical stop / location
 * as an active appointment. Inherits address, coordinates, travel_time = 0,
 * and sets up unified or separate billing.
 */
export async function createFamilyServiceAppointment(
  input: CreateFamilyServiceInput
): Promise<CreateFamilyServiceResult> {
  try {
    const nowIso = new Date().toISOString();

    // 1. Fetch parent appointment with client details
    const { data: parentApp, error: parentErr } = await (supabase.from('appointments') as any)
      .select(`
        *,
        client:client_id (*),
        service:service_id (*)
      `)
      .eq('id', input.parentAppointmentId)
      .single();

    if (parentErr || !parentApp) {
      throw new Error('No se encontró la cita titular de referencia.');
    }

    const parentClient = parentApp.client;
    const parentDate = parentApp.appointment_date;

    // 2. Client resolution:
    // Create dedicated named profile or associate with parent
    let targetClientId = parentApp.client_id;
    const cleanName = input.beneficiaryName.trim() || `${input.relationship} de ${parentClient.full_name}`;

    if (input.chargeMode === 'separado' || cleanName !== parentClient.full_name) {
      const pseudoPhone = `ESP-FAM-${Date.now().toString().slice(-7)}`;
      const famClientInsert: Record<string, any> = {
        phone: pseudoPhone,
        full_name: cleanName,
        address_text: parentClient.address_text,
        address_reference: parentClient.address_reference,
        lat: parentClient.lat,
        lng: parentClient.lng,
        total_visits: 1,
        no_shows: 0,
        last_visit_date: nowIso,
      };
      if (parentApp.barber_id) {
        famClientInsert.barber_id = parentApp.barber_id;
      }
      const { data: newClient, error: clientErr } = await (supabase.from('clients') as any)
        .insert(famClientInsert)
        .select()
        .single();

      if (!clientErr && newClient) {
        targetClientId = newClient.id;
      }
    }

    // 3. Compute consecutive start & end times
    const { startTime, endTime } = getLocalTimes(input.durationMinutes || 45);

    const token = generateWalkInTrackingToken();
    const isCompleted = input.mode === 'completada';

    const noteTag = `[PARENT_ID:${parentApp.id}] ${
      input.chargeMode === 'unificado' ? '[UNIFIED_BILL] ' : ''
    }[Familiar: ${input.relationship}] ${cleanName} - Parada con ${parentClient.full_name}${
      input.chargeMode === 'unificado' ? ' (Cuenta Unificada)' : ''
    }`;

    const appointmentPayload: any = {
      tracking_token: token,
      client_id: targetClientId,
      service_id: input.serviceId,
      appointment_date: parentDate,
      start_time: startTime,
      end_time: endTime,
      travel_time_minutes: 0,
      service_mode: parentApp.service_mode || 'domicilio',
      price: input.price,
      status: isCompleted ? 'completada' : 'en_sitio',
      whatsapp_notified: false,
      notes: input.notes ? `${noteTag} | ${input.notes}` : noteTag,
    };
    if (parentApp.barber_id) {
      appointmentPayload.barber_id = parentApp.barber_id;
    }

    if (isCompleted && input.paymentDetails) {
      appointmentPayload.payment_method = input.paymentDetails.payment_method;
      appointmentPayload.cash_amount = input.paymentDetails.cash_amount;
      appointmentPayload.transfer_amount = input.paymentDetails.transfer_amount;
      appointmentPayload.transfer_breakdown = input.paymentDetails.transfer_breakdown || [];
    }

    // 4. Insert appointment with fallback resilience
    let { data: createdApp, error: appErr } = await (supabase.from('appointments') as any)
      .insert(appointmentPayload)
      .select(`
        *,
        client:client_id (*),
        service:service_id (*)
      `)
      .single();

    if (
      appErr &&
      appErr.message &&
      (appErr.message.includes('transfer_breakdown') ||
        appErr.message.includes('column') ||
        appErr.message.includes('schema cache'))
    ) {
      delete appointmentPayload.transfer_breakdown;
      const retry = await (supabase.from('appointments') as any)
        .insert(appointmentPayload)
        .select(`
          *,
          client:client_id (*),
          service:service_id (*)
        `)
        .single();
      createdApp = retry.data;
      appErr = retry.error;
    }

    if (appErr || !createdApp) {
      throw new Error(appErr?.message || 'Error al registrar el servicio familiar.');
    }

    return {
      success: true,
      appointment: createdApp as AppointmentWithDetails,
    };
  } catch (err: any) {
    console.error('[createFamilyServiceAppointment] Exception:', err);
    return {
      success: false,
      error: err.message || 'Error inesperado al registrar servicio familiar.',
    };
  }
}

/**
 * Completes a primary appointment along with all its unified family services
 * in a single unified payment transaction.
 */
export async function completeStopWithFamilyAppointments(
  primaryAppointmentId: string,
  primaryClientId: string,
  unifiedChildAppointments: { id: string; clientId: string }[],
  payment: CompleteAppointmentPayment
): Promise<boolean> {
  try {
    const nowIso = new Date().toISOString();

    // 1. Complete primary appointment with the full visit payment
    const primarySuccess = await completeAppointment(
      primaryAppointmentId,
      primaryClientId,
      payment
    );

    if (!primarySuccess) {
      console.error('[completeStopWithFamilyAppointments] Failed to complete primary appointment');
      return false;
    }

    // 2. Mark each unified child appointment as completed
    for (const child of unifiedChildAppointments) {
      const childPayload: any = {
        status: 'completada',
        payment_method: payment.payment_method,
        cash_amount: 0,
        transfer_amount: 0,
        transfer_breakdown: [],
      };

      let { error: childErr } = await (supabase.from('appointments') as any)
        .update(childPayload)
        .eq('id', child.id);

      if (
        childErr &&
        childErr.message &&
        (childErr.message.includes('transfer_breakdown') || childErr.message.includes('column'))
      ) {
        delete childPayload.transfer_breakdown;
        const retry = await (supabase.from('appointments') as any)
          .update(childPayload)
          .eq('id', child.id);
        childErr = retry.error;
      }

      // Update child client total_visits
      if (child.clientId) {
        try {
          const { data: cData } = await (supabase.from('clients') as any)
            .select('total_visits')
            .eq('id', child.clientId)
            .single();
          const visits = cData?.total_visits || 0;
          await (supabase.from('clients') as any)
            .update({
              total_visits: visits + 1,
              last_visit_date: nowIso,
            })
            .eq('id', child.clientId);
        } catch {
          // ignore client visit update errors
        }
      }
    }

    return true;
  } catch (err) {
    console.error('[completeStopWithFamilyAppointments] Exception:', err);
    return false;
  }
}
