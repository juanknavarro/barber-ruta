import { supabase } from '@/lib/supabase/client';
import { calculateTravelTime } from './routing';
import { BarberConfig, ServiceMode } from '@/types/database';
import { APP_NAME } from '@/lib/brand';

export interface AvailableSlot {
  time: string; // "09:00"
  travelTimeMinutes: number;
}

interface AppointmentWithClientLoc {
  id: string;
  start_time: string;
  end_time: string;
  service_mode?: ServiceMode;
  clients: {
    lat: number;
    lng: number;
  } | null;
}

// Helper to convert "HH:mm:ss" or "HH:mm" to minutes from midnight
function parseTimeToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + (minutes || 0);
}

// Helper to convert minutes from midnight to "HH:mm"
function formatMinutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

const DEFAULT_CONFIG: BarberConfig = {
  id: 'default',
  business_name: APP_NAME,
  barber_name: 'Barbero Pro',
  phone: '+573001234567',
  base_address: 'Centro, Montería',
  base_lat: 8.7509,
  base_lng: -75.8814,
  work_start_time: '08:00:00',
  work_end_time: '19:00:00',
  buffer_minutes: 15,
  operation_mode: 'domicilio',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

/**
 * Calculates available time slots for a given date, service duration, and client coordinates.
 * Strictly respects motorcycle travel times computed via OSRM, buffer times, and prior/subsequent appointments.
 */
export async function getAvailableSlots(
  date: string,
  serviceDuration: number,
  clientLat: number,
  clientLng: number,
  barberId?: string | null
): Promise<AvailableSlot[]> {
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;

    // 1. Fetch barber config
    let config = DEFAULT_CONFIG;
    let configQuery = supabase.from('barber_config').select('*');
    if (validBarberId) {
      configQuery = configQuery.eq('barber_id', validBarberId);
    }
    const { data: configData, error: configError } = await configQuery
      .limit(1)
      .maybeSingle();

    if (!configError && configData) {
      config = configData as BarberConfig;
    }

    // 2. Fetch existing appointments for the target date
    let appQuery = supabase
      .from('appointments')
      .select(`
        id,
        start_time,
        end_time,
        status,
        service_mode,
        clients:client_id (
          lat,
          lng
        )
      `)
      .eq('appointment_date', date)
      .neq('status', 'cancelada')
      .neq('status', 'no_asistio');

    if (validBarberId) {
      appQuery = appQuery.eq('barber_id', validBarberId);
    }

    const { data: appointmentsData, error: appError } = await appQuery;

    const appointments: AppointmentWithClientLoc[] = (appointmentsData as any) || [];

    // Sort appointments chronologically by start_time
    appointments.sort(
      (a, b) => parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time)
    );

    const workStartMin = parseTimeToMinutes(config.work_start_time);
    const workEndMin = parseTimeToMinutes(config.work_end_time);
    const bufferMin = config.buffer_minutes ?? 15;

    // Check if requested date is today to avoid booking in the past
    const todayStr = new Date().toISOString().split('T')[0];
    const isToday = date === todayStr;
    const now = new Date();
    const currentMinToday = now.getHours() * 60 + now.getMinutes();

    // Cache precalculated travel time from Base Shop to Client
    const travelFromBase = await calculateTravelTime(
      config.base_lat,
      config.base_lng,
      clientLat,
      clientLng
    );

    const availableSlots: AvailableSlot[] = [];

    // Step every 30 minutes between work_start_time and work_end_time
    for (
      let slotStart = workStartMin;
      slotStart + serviceDuration <= workEndMin;
      slotStart += 30
    ) {
      const slotEnd = slotStart + serviceDuration;

      // If today, slot must be at least 30 min in the future
      if (isToday && slotStart <= currentMinToday + 30) {
        continue;
      }

      // Check direct collision with any appointment
      const hasDirectOverlap = appointments.some((app) => {
        const appStart = parseTimeToMinutes(app.start_time);
        const appEnd = parseTimeToMinutes(app.end_time);
        // Overlap occurs if slot starts before app ends AND slot ends after app starts
        return slotStart < appEnd && slotEnd > appStart;
      });

      if (hasDirectOverlap) {
        continue;
      }

      // Find the appointment immediately preceding this candidate slot
      const prevApps = appointments.filter(
        (app) => parseTimeToMinutes(app.end_time) <= slotStart
      );
      const prevApp = prevApps.length > 0 ? prevApps[prevApps.length - 1] : null;

      // Find the appointment immediately succeeding this candidate slot
      const nextApps = appointments.filter(
        (app) => parseTimeToMinutes(app.start_time) >= slotEnd
      );
      const nextApp = nextApps.length > 0 ? nextApps[0] : null;

      let travelTimeToThisClientMin = travelFromBase.durationMinutes;

      // A) EVALUATE PREVIOUS ORIGIN
      if (!prevApp) {
        // Origin is Base shop
        const earliestArrivalFromBase = workStartMin + travelFromBase.durationMinutes;
        if (slotStart < earliestArrivalFromBase) {
          continue; // Barber cannot arrive from base in time
        }
      } else {
        // Origin is the shop if previous appointment was 'local', otherwise the previous client's home
        const prevLat = prevApp.service_mode === 'local'
          ? config.base_lat
          : (prevApp.clients?.lat ?? config.base_lat);
        const prevLng = prevApp.service_mode === 'local'
          ? config.base_lng
          : (prevApp.clients?.lng ?? config.base_lng);
        const prevEndMin = parseTimeToMinutes(prevApp.end_time);

        const routeFromPrev = await calculateTravelTime(
          prevLat,
          prevLng,
          clientLat,
          clientLng
        );

        travelTimeToThisClientMin = routeFromPrev.durationMinutes;
        const earliestArrival = prevEndMin + bufferMin + routeFromPrev.durationMinutes;

        if (slotStart < earliestArrival) {
          continue; // Barber doesn't have time to travel from previous stop
        }
      }

      // B) EVALUATE SUBSEQUENT APPOINTMENT
      if (nextApp) {
        const nextLat = nextApp.service_mode === 'local'
          ? config.base_lat
          : (nextApp.clients?.lat ?? config.base_lat);
        const nextLng = nextApp.service_mode === 'local'
          ? config.base_lng
          : (nextApp.clients?.lng ?? config.base_lng);
        const nextStartMin = parseTimeToMinutes(nextApp.start_time);

        const routeToNext = await calculateTravelTime(
          clientLat,
          clientLng,
          nextLat,
          nextLng
        );

        const latestDepartureAllowed = nextStartMin - bufferMin - routeToNext.durationMinutes;

        if (slotEnd > latestDepartureAllowed) {
          continue; // Barber cannot finish and travel in time to next client
        }
      }

      // Valid slot!
      availableSlots.push({
        time: formatMinutesToTime(slotStart),
        travelTimeMinutes: travelTimeToThisClientMin,
      });
    }

    return availableSlots;
  } catch (error) {
    console.error('[Availability Engine] Error computing slots:', error);
    return [];
  }
}

