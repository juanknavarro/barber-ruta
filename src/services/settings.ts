import { supabase } from '@/lib/supabase/client';
import { BarberConfig, CustomBankConfig, Service } from '@/types/database';
import { APP_NAME } from '@/lib/brand';

export const DEFAULT_CUSTOM_BANKS: CustomBankConfig[] = [
  { id: 'nequi', label: 'Nequi', active: true },
  { id: 'bancolombia', label: 'Bancolombia', active: true },
  { id: 'daviplata', label: 'Daviplata', active: true },
  { id: 'bbva', label: 'BBVA', active: true },
  { id: 'movii', label: 'Movii', active: true },
  { id: 'otro', label: 'Otro Banco', active: true },
];

const DEFAULT_CONFIG: BarberConfig = {
  id: 'default',
  business_name: APP_NAME,
  barber_name: 'Carlos "El Mago" Mendoza',
  phone: '+573001234567',
  base_address: 'Calle 41 # 15-20, Centro, Montería',
  base_lat: 8.7509,
  base_lng: -75.8814,
  work_start_time: '08:00:00',
  work_end_time: '19:00:00',
  buffer_minutes: 15,
  operation_mode: 'domicilio',
  logo_url: null,
  custom_banks: DEFAULT_CUSTOM_BANKS,
  created_at: '2026-10-30T00:00:00.000Z',
  updated_at: '2026-10-30T00:00:00.000Z',
};

/**
 * Fetches the current barber and business operational configuration
 */
export async function getBarberConfig(barberId?: string | null): Promise<BarberConfig> {
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    let query = supabase.from('barber_config').select('*');
    if (validBarberId) {
      query = query.eq('barber_id', validBarberId);
    }
    const { data, error } = await query.limit(1).maybeSingle();

    if (error || !data) {
      return DEFAULT_CONFIG;
    }

    const config = data as BarberConfig;
    if (!config.custom_banks || config.custom_banks.length === 0) {
      config.custom_banks = DEFAULT_CUSTOM_BANKS;
    }

    // Check client storage cache for resilient custom banks persistence (only if single-tenant or matching)
    if (typeof window !== 'undefined' && !validBarberId) {
      try {
        const saved = localStorage.getItem('barber_custom_banks');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            config.custom_banks = parsed;
          }
        }
      } catch {}
    }

    return config;
  } catch (err) {
    console.error('[getBarberConfig] Error:', err);
    return DEFAULT_CONFIG;
  }
}

/**
 * Ensures a newly created barber has an initial barber_config row and starter services
 */
export async function ensureBarberInitialized(
  barberId: string,
  barberName?: string,
  businessName?: string
): Promise<void> {
  if (!barberId || barberId === 'default-admin-01') return;
  try {
    const { data: existingConfig } = await (supabase.from('barber_config') as any)
      .select('id')
      .eq('barber_id', barberId)
      .limit(1)
      .maybeSingle();

    if (!existingConfig) {
      await (supabase.from('barber_config') as any).insert({
        barber_id: barberId,
        business_name: businessName?.trim() || `${barberName || APP_NAME}`,
        barber_name: barberName?.trim() || 'Barbero',
        phone: '+573000000000',
        base_address: 'Sede Principal',
        base_lat: DEFAULT_CONFIG.base_lat,
        base_lng: DEFAULT_CONFIG.base_lng,
        work_start_time: DEFAULT_CONFIG.work_start_time,
        work_end_time: DEFAULT_CONFIG.work_end_time,
        buffer_minutes: DEFAULT_CONFIG.buffer_minutes,
        operation_mode: 'domicilio',
        custom_banks: DEFAULT_CUSTOM_BANKS,
      });
    }

    const { data: existingServices } = await (supabase.from('services') as any)
      .select('id')
      .eq('barber_id', barberId)
      .limit(1);

    if (!existingServices || existingServices.length === 0) {
      await (supabase.from('services') as any).insert([
        {
          barber_id: barberId,
          name: 'Corte Clásico & Fade',
          description: 'Corte moderno con degradado y terminación a navaja.',
          duration_minutes: 45,
          price: 25000,
          active: true,
        },
        {
          barber_id: barberId,
          name: 'Corte + Barba VIP',
          description: 'Corte completo, perfilado de barba con toalla caliente e hidratación.',
          duration_minutes: 60,
          price: 38000,
          active: true,
        },
        {
          barber_id: barberId,
          name: 'Perfilado de Barba',
          description: 'Diseño y rebaje de barba con navaja y bálsamo.',
          duration_minutes: 30,
          price: 18000,
          active: true,
        },
      ]);
    }
  } catch (err) {
    console.warn('[ensureBarberInitialized] Error:', err);
  }
}

/**
 * Updates (or inserts if empty) the barber configuration
 */
export async function updateBarberConfig(
  configId: string,
  updates: Partial<BarberConfig>,
  barberId?: string | null
): Promise<{ success: boolean; data?: BarberConfig; error?: string }> {
  try {
    // Cache custom banks locally for instant resilience
    if (typeof window !== 'undefined' && updates.custom_banks) {
      try {
        localStorage.setItem('barber_custom_banks', JSON.stringify(updates.custom_banks));
      } catch {}
    }

    // Strip immutable/meta fields before sending to Supabase
    const cleanUpdates: Record<string, any> = { ...updates };
    delete cleanUpdates.id;
    delete cleanUpdates.created_at;
    delete cleanUpdates.updated_at;

    // Helper to log PostgREST errors clearly without triggering Next.js red overlay
    const logWarn = (context: string, err: any) => {
      console.warn(`[updateBarberConfig] ${context}:`, {
        code: err?.code,
        message: err?.message,
        details: err?.details,
        hint: err?.hint,
      });
    };

    // Determine target row id (handle empty table or 'default' placeholder id)
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    let targetId: string | null = configId && configId !== 'default' ? configId : null;

    if (!targetId) {
      let existingQuery = (supabase.from('barber_config') as any).select('id');
      if (validBarberId) {
        existingQuery = existingQuery.eq('barber_id', validBarberId);
      }
      const { data: existingRow } = await existingQuery.limit(1).maybeSingle();
      if (existingRow?.id) {
        targetId = existingRow.id;
      }
    }

    const executeWrite = async (payload: Record<string, any>, rowId: string | null) => {
      if (rowId) {
        return await (supabase.from('barber_config') as any)
          .update(payload)
          .eq('id', rowId)
          .select()
          .maybeSingle();
      } else {
        const insertPayload: Record<string, any> = {
          business_name: DEFAULT_CONFIG.business_name,
          barber_name: DEFAULT_CONFIG.barber_name,
          phone: DEFAULT_CONFIG.phone,
          base_address: DEFAULT_CONFIG.base_address,
          base_lat: DEFAULT_CONFIG.base_lat,
          base_lng: DEFAULT_CONFIG.base_lng,
          work_start_time: DEFAULT_CONFIG.work_start_time,
          work_end_time: DEFAULT_CONFIG.work_end_time,
          buffer_minutes: DEFAULT_CONFIG.buffer_minutes,
          operation_mode: DEFAULT_CONFIG.operation_mode,
          logo_url: DEFAULT_CONFIG.logo_url,
          custom_banks: DEFAULT_CUSTOM_BANKS,
          ...payload,
        };
        if (validBarberId) {
          insertPayload.barber_id = validBarberId;
        }
        return await (supabase.from('barber_config') as any)
          .insert(insertPayload)
          .select()
          .single();
      }
    };

    let { data, error } = await executeWrite(cleanUpdates, targetId);

    // If update affected 0 rows (row was deleted externally), fall back to insert
    if (!error && !data && targetId) {
      const insertRes = await executeWrite(cleanUpdates, null);
      data = insertRes.data;
      error = insertRes.error;
    }

    // Graceful retry if optional columns are missing in Supabase schema cache
    if (error && error.message && (error.message.includes('custom_banks') || error.message.includes('operation_mode') || error.message.includes('logo_url') || error.message.includes('schema cache') || error.message.includes('column'))) {
      logWarn('Retrying without unsupported column', error);
      const retryUpdates = { ...cleanUpdates };
      if (error.message.includes('custom_banks')) delete retryUpdates.custom_banks;
      if (error.message.includes('operation_mode')) delete retryUpdates.operation_mode;
      if (error.message.includes('logo_url')) delete retryUpdates.logo_url;
      const retry = await executeWrite(retryUpdates, targetId);
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      logWarn('Write failed', error || { message: 'No data returned from barber_config' });
      return { success: false, error: error?.message || 'No se pudo guardar la configuración en Supabase.' };
    }

    const config = data as BarberConfig;
    if (!config.custom_banks || config.custom_banks.length === 0) {
      config.custom_banks = updates.custom_banks || DEFAULT_CUSTOM_BANKS;
    }

    return { success: true, data: config };
  } catch (err: any) {
    console.warn('[updateBarberConfig] Exception:', {
      code: err?.code,
      message: err?.message,
      details: err?.details,
      hint: err?.hint,
    });
    return { success: false, error: err?.message || 'Error al guardar la configuración.' };
  }
}

/**
 * Fetches all services (active and inactive) for administration
 */
export async function getAllServices(barberId?: string | null): Promise<Service[]> {
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    let query = supabase
      .from('services')
      .select('*')
      .order('price', { ascending: true });

    if (validBarberId) {
      query = query.eq('barber_id', validBarberId);
    }

    const { data, error } = await query;

    if (error || !data) return [];
    return data as Service[];
  } catch (err) {
    console.error('[getAllServices] Error:', err);
    return [];
  }
}

/**
 * Creates a new service in Supabase
 */
export async function createService(newService: {
  name: string;
  description?: string;
  duration_minutes: number;
  price: number;
  active?: boolean;
}, barberId?: string | null): Promise<{ success: boolean; service?: Service; error?: string }> {
  try {
    const validBarberId = barberId && barberId !== 'default-admin-01' ? barberId : null;
    const payload: Record<string, any> = {
      name: newService.name,
      description: newService.description || null,
      duration_minutes: Number(newService.duration_minutes),
      price: Number(newService.price),
      active: newService.active ?? true,
    };
    if (validBarberId) {
      payload.barber_id = validBarberId;
    }

    const { data, error } = await (supabase.from('services') as any)
      .insert(payload)
      .select()
      .single();

    if (error || !data) {
      console.error('[createService] Error:', error);
      return { success: false, error: error?.message || 'Error al crear servicio.' };
    }

    return { success: true, service: data as Service };
  } catch (err: any) {
    console.error('[createService] Exception:', err);
    return { success: false, error: err.message || 'Error inesperado al crear servicio.' };
  }
}

/**
 * Updates an existing service (price, duration, name, description, active status)
 */
export async function updateService(
  serviceId: string,
  updates: Partial<Service>
): Promise<{ success: boolean; service?: Service; error?: string }> {
  try {
    const { data, error } = await (supabase.from('services') as any)
      .update(updates)
      .eq('id', serviceId)
      .select()
      .single();

    if (error || !data) {
      console.error('[updateService] Error:', error);
      return { success: false, error: error?.message || 'Error al actualizar servicio.' };
    }

    return { success: true, service: data as Service };
  } catch (err: any) {
    console.error('[updateService] Exception:', err);
    return { success: false, error: err.message || 'Error inesperado al actualizar servicio.' };
  }
}

/**
 * Toggles active/inactive status of a service
 */
export async function toggleServiceActive(
  serviceId: string,
  active: boolean
): Promise<boolean> {
  try {
    const { error } = await (supabase.from('services') as any)
      .update({ active })
      .eq('id', serviceId);

    return !error;
  } catch (err) {
    console.error('[toggleServiceActive] Error:', err);
    return false;
  }
}

/**
 * Deletes a service from Supabase
 */
export async function deleteService(
  serviceId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await (supabase.from('services') as any)
      .delete()
      .eq('id', serviceId);

    if (error) {
      console.error('[deleteService] Error:', error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    console.error('[deleteService] Exception:', err);
    return { success: false, error: err.message || 'Error inesperado al eliminar el servicio.' };
  }
}


