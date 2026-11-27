import { supabase } from '@/lib/supabase/client';
import { calculateTravelTime } from './routing';
import { Client, Appointment, BarberConfig, ServiceMode } from '@/types/database';

export interface ClientProfile {
  id: string;
  phone: string;
  full_name: string;
  address_text: string;
  address_reference: string | null;
  lat: number;
  lng: number;
  total_visits: number;
}

export interface CreateBookingInput {
  phone: string;
  fullName: string;
  addressText: string;
  addressReference?: string;
  lat: number;
  lng: number;
  serviceId: string;
  appointmentDate: string; // YYYY-MM-DD
  startTime: string;       // HH:mm
  serviceDuration: number; // minutes
  price: number;           // COP
  serviceMode?: ServiceMode;
  barberId?: string | null;
  notes?: string;
}

export interface BookingResult {
  success: boolean;
  trackingToken?: string;
  appointment?: Appointment;
  client?: Client;
  error?: string;
}

// Clean phone number (remove spaces, symbols, keep last 10 digits or clean text)
export function normalizePhone(rawPhone: string): string {
  const digitsOnly = rawPhone.replace(/\D/g, '');
  if (digitsOnly.length >= 10) {
    return digitsOnly.slice(-10);
  }
  return digitsOnly;
}

// Generate short, URL-friendly tracking token (e.g. "BR-9A82FC")
function generateTrackingToken(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let token = 'BR-';
  for (let i = 0; i < 6; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

// Add minutes to "HH:mm" and return "HH:mm:00"
function addMinutesToTime(timeStr: string, minutesToAdd: number): string {
  const [h, m] = timeStr.split(':').map(Number);
  const total = h * 60 + m + minutesToAdd;
  const newH = Math.floor(total / 60);
  const newM = total % 60;
  return `${newH.toString().padStart(2, '0')}:${newM.toString().padStart(2, '0')}:00`;
}

/**
 * Searches the clients table by phone number for quick auto-recognition.
 */
export async function findClientByPhone(
  phone: string,
  barberId?: string | null
): Promise<ClientProfile | null> {
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone || cleanPhone.length < 10) {
    return null;
  }

  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    let query = supabase
      .from('clients')
      .select('id, phone, full_name, address_text, address_reference, lat, lng, total_visits')
      .or(`phone.eq.${cleanPhone},phone.eq.+57${cleanPhone}`);

    if (validBarberId) {
      query = query.eq('barber_id', validBarberId);
    }

    const { data, error } = await query.limit(1).maybeSingle();

    if (error) {
      console.warn('[findClientByPhone] Supabase query error:', error.message);
      return null;
    }

    if (!data) return null;
    return data as unknown as ClientProfile;
  } catch (err) {
    console.error('[findClientByPhone] Exception:', err);
    return null;
  }
}

/**
 * Creates or updates the client, calculates travel time from the previous location,
 * and saves the appointment with a unique tracking token.
 */
export async function createAppointment(input: CreateBookingInput): Promise<BookingResult> {
  try {
    const cleanPhone = normalizePhone(input.phone);
    if (!cleanPhone || cleanPhone.length < 10) {
      return { success: false, error: 'Número de celular inválido (mínimo 10 dígitos).' };
    }

    const effectiveServiceMode: ServiceMode = input.serviceMode || 'domicilio';
    const validBarberId =
      input.barberId && input.barberId !== 'default-admin-01' ? input.barberId : null;

    // Fetch barber base location upfront (needed for 'local' mode and origin fallback)
    let barberBaseAddress = 'Local Principal';
    let barberBaseLat = 8.7509;
    let barberBaseLng = -75.8814;

    let configQuery = supabase
      .from('barber_config')
      .select('base_address, base_lat, base_lng');
    if (validBarberId) {
      configQuery = configQuery.eq('barber_id', validBarberId);
    }
    const { data: configData } = await configQuery.limit(1).maybeSingle();

    if (configData) {
      const cfg = configData as BarberConfig;
      barberBaseAddress = cfg.base_address || barberBaseAddress;
      barberBaseLat = cfg.base_lat ?? barberBaseLat;
      barberBaseLng = cfg.base_lng ?? barberBaseLng;
    }

    const destLat = effectiveServiceMode === 'local' ? barberBaseLat : input.lat;
    const destLng = effectiveServiceMode === 'local' ? barberBaseLng : input.lng;

    // 1. Check or Upsert Client (scoped to barber_id when present)
    const existingClient = await findClientByPhone(cleanPhone, validBarberId);
    let clientId: string;
    let savedClient: Client;

    if (existingClient) {
      clientId = existingClient.id;
      // If booking in local mode, only update full_name so we don't overwrite the client's saved home address
      const clientUpdatePayload =
        effectiveServiceMode === 'local'
          ? { full_name: input.fullName }
          : {
              full_name: input.fullName,
              address_text: input.addressText,
              address_reference: input.addressReference || null,
              lat: input.lat,
              lng: input.lng,
            };

      const { data: updatedClient, error: updateErr } = await (supabase
        .from('clients') as any)
        .update(clientUpdatePayload)
        .eq('id', clientId)
        .select()
        .single();

      if (updateErr) {
        console.error('Error updating existing client:', updateErr);
      }
      savedClient = (updatedClient as Client) || existingClient;
    } else {
      // Insert new client (use barber base location if 'local' mode)
      const clientInsertPayload: Record<string, any> = {
        phone: cleanPhone,
        full_name: input.fullName,
        address_text:
          effectiveServiceMode === 'local'
            ? input.addressText.trim() || barberBaseAddress
            : input.addressText,
        address_reference:
          effectiveServiceMode === 'local'
            ? input.addressReference || 'Atención en local'
            : input.addressReference || null,
        lat: destLat,
        lng: destLng,
        total_visits: 0,
        no_shows: 0,
      };
      if (validBarberId) {
        clientInsertPayload.barber_id = validBarberId;
      }

      const { data: newClient, error: insertErr } = await (supabase
        .from('clients') as any)
        .insert(clientInsertPayload)
        .select()
        .single();

      if (insertErr || !newClient) {
        console.error('Error creating client:', insertErr);
        return { success: false, error: 'No se pudo registrar la información del cliente.' };
      }
      clientId = newClient.id;
      savedClient = newClient as Client;
    }

    // 2. Determine previous location on that date to compute real motorcycle travel time
    let priorQuery = supabase
      .from('appointments')
      .select(`
        id,
        end_time,
        service_mode,
        clients:client_id ( lat, lng )
      `)
      .eq('appointment_date', input.appointmentDate)
      .lte('end_time', `${input.startTime}:00`)
      .neq('status', 'cancelada')
      .neq('status', 'no_asistio');

    if (validBarberId) {
      priorQuery = priorQuery.eq('barber_id', validBarberId);
    }

    const { data: priorAppointments } = await priorQuery
      .order('end_time', { ascending: false })
      .limit(1);

    let originLat = barberBaseLat;
    let originLng = barberBaseLng;

    if (priorAppointments && priorAppointments.length > 0) {
      const prevApp = priorAppointments[0] as any;
      if (prevApp.service_mode === 'local') {
        originLat = barberBaseLat;
        originLng = barberBaseLng;
      } else if (prevApp.clients?.lat && prevApp.clients?.lng) {
        originLat = prevApp.clients.lat;
        originLng = prevApp.clients.lng;
      }
    }

    // Compute motorcycle route duration with OSRM (Local->Local is 0 min, Domicilio->Local calculates return trip)
    const route = await calculateTravelTime(originLat, originLng, destLat, destLng);
    const travelTimeMinutes = route.durationMinutes;

    // 3. Prepare Appointment Record
    const trackingToken = generateTrackingToken();
    const formattedStartTime = input.startTime.includes(':') && input.startTime.split(':').length === 2
      ? `${input.startTime}:00`
      : input.startTime;
    const formattedEndTime = addMinutesToTime(input.startTime, input.serviceDuration);

    const appointmentPayload: any = {
      tracking_token: trackingToken,
      client_id: clientId,
      service_id: input.serviceId,
      appointment_date: input.appointmentDate,
      start_time: formattedStartTime,
      end_time: formattedEndTime,
      travel_time_minutes: travelTimeMinutes,
      service_mode: effectiveServiceMode,
      price: input.price,
      status: 'confirmada' as const,
      whatsapp_notified: false,
      notes: input.notes || null,
    };
    if (validBarberId) {
      appointmentPayload.barber_id = validBarberId;
    }

    let { data: createdApp, error: appErr } = await (supabase
      .from('appointments') as any)
      .insert(appointmentPayload)
      .select()
      .single();

    if (appErr && appErr.message && appErr.message.includes('service_mode')) {
      const fallbackPayload = { ...appointmentPayload };
      delete fallbackPayload.service_mode;
      const retry = await (supabase
        .from('appointments') as any)
        .insert(fallbackPayload)
        .select()
        .single();
      createdApp = retry.data;
      appErr = retry.error;
    }

    if (appErr || !createdApp) {
      console.error('Error inserting appointment:', appErr);
      return { success: false, error: 'Error al reservar la cita. Por favor intenta de nuevo.' };
    }

    return {
      success: true,
      trackingToken,
      appointment: createdApp as Appointment,
      client: savedClient,
    };
  } catch (error: any) {
    console.error('[createAppointment] Exception:', error);
    return { success: false, error: error.message || 'Error inesperado al agendar.' };
  }
}
