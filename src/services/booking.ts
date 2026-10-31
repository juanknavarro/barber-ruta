import { supabase } from '@/lib/supabase/client';
import { calculateTravelTime } from './routing';
import { Client, Appointment, BarberConfig } from '@/types/database';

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
export async function findClientByPhone(phone: string): Promise<ClientProfile | null> {
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone || cleanPhone.length < 10) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from('clients')
      .select('id, phone, full_name, address_text, address_reference, lat, lng, total_visits')
      .or(`phone.eq.${cleanPhone},phone.eq.+57${cleanPhone}`)
      .limit(1)
      .maybeSingle();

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

    // 1. Check or Upsert Client
    const existingClient = await findClientByPhone(cleanPhone);
    let clientId: string;
    let savedClient: Client;

    if (existingClient) {
      clientId = existingClient.id;
      // Update with latest address/coords if modified
      const { data: updatedClient, error: updateErr } = await (supabase
        .from('clients') as any)
        .update({
          full_name: input.fullName,
          address_text: input.addressText,
          address_reference: input.addressReference || null,
          lat: input.lat,
          lng: input.lng,
        })
        .eq('id', clientId)
        .select()
        .single();

      if (updateErr) {
        console.error('Error updating existing client:', updateErr);
      }
      savedClient = (updatedClient as Client) || existingClient;
    } else {
      // Insert new client
      const { data: newClient, error: insertErr } = await (supabase
        .from('clients') as any)
        .insert({
          phone: cleanPhone,
          full_name: input.fullName,
          address_text: input.addressText,
          address_reference: input.addressReference || null,
          lat: input.lat,
          lng: input.lng,
          total_visits: 0,
          no_shows: 0,
        })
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
    const { data: priorAppointments } = await supabase
      .from('appointments')
      .select(`
        id,
        end_time,
        clients:client_id ( lat, lng )
      `)
      .eq('appointment_date', input.appointmentDate)
      .lte('end_time', `${input.startTime}:00`)
      .neq('status', 'cancelada')
      .order('end_time', { ascending: false })
      .limit(1);

    let originLat = 8.7509; // fallback
    let originLng = -75.8814;

    if (priorAppointments && priorAppointments.length > 0) {
      const prevLoc = (priorAppointments[0] as any).clients;
      if (prevLoc?.lat && prevLoc?.lng) {
        originLat = prevLoc.lat;
        originLng = prevLoc.lng;
      }
    } else {
      // Use barber config base location
      const { data: config } = await supabase
        .from('barber_config')
        .select('base_lat, base_lng')
        .limit(1)
        .maybeSingle();

      if (config) {
        originLat = (config as BarberConfig).base_lat;
        originLng = (config as BarberConfig).base_lng;
      }
    }

    // Compute motorcycle route duration with OSRM
    const route = await calculateTravelTime(originLat, originLng, input.lat, input.lng);
    const travelTimeMinutes = route.durationMinutes;

    // 3. Prepare Appointment Record
    const trackingToken = generateTrackingToken();
    const formattedStartTime = input.startTime.includes(':') && input.startTime.split(':').length === 2
      ? `${input.startTime}:00`
      : input.startTime;
    const formattedEndTime = addMinutesToTime(input.startTime, input.serviceDuration);

    const appointmentPayload = {
      tracking_token: trackingToken,
      client_id: clientId,
      service_id: input.serviceId,
      appointment_date: input.appointmentDate,
      start_time: formattedStartTime,
      end_time: formattedEndTime,
      travel_time_minutes: travelTimeMinutes,
      price: input.price,
      status: 'confirmada' as const,
      whatsapp_notified: false,
      notes: input.notes || null,
    };

    const { data: createdApp, error: appErr } = await (supabase
      .from('appointments') as any)
      .insert(appointmentPayload)
      .select()
      .single();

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
