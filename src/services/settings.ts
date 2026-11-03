import { supabase } from '@/lib/supabase/client';
import { BarberConfig, CustomBankConfig, Service } from '@/types/database';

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
  business_name: 'BarberRuta VIP Domicilios',
  barber_name: 'Carlos "El Mago" Mendoza',
  phone: '+573001234567',
  base_address: 'Calle 41 # 15-20, Centro, Montería',
  base_lat: 8.7509,
  base_lng: -75.8814,
  work_start_time: '08:00:00',
  work_end_time: '19:00:00',
  buffer_minutes: 15,
  custom_banks: DEFAULT_CUSTOM_BANKS,
  created_at: '2026-10-30T00:00:00.000Z',
  updated_at: '2026-10-30T00:00:00.000Z',
};

/**
 * Fetches the current barber and business operational configuration
 */
export async function getBarberConfig(): Promise<BarberConfig> {
  try {
    const { data, error } = await supabase
      .from('barber_config')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      return DEFAULT_CONFIG;
    }

    const config = data as BarberConfig;
    if (!config.custom_banks || config.custom_banks.length === 0) {
      config.custom_banks = DEFAULT_CUSTOM_BANKS;
    }

    // Check client storage cache for resilient custom banks persistence
    if (typeof window !== 'undefined') {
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
 * Updates the barber configuration (business name, barber name, phone, base address, hours, buffer, custom banks)
 */
export async function updateBarberConfig(
  configId: string,
  updates: Partial<BarberConfig>
): Promise<{ success: boolean; data?: BarberConfig; error?: string }> {
  try {
    // Cache custom banks locally for instant resilience
    if (typeof window !== 'undefined' && updates.custom_banks) {
      try {
        localStorage.setItem('barber_custom_banks', JSON.stringify(updates.custom_banks));
      } catch {}
    }

    let { data, error } = await (supabase.from('barber_config') as any)
      .update(updates)
      .eq('id', configId)
      .select()
      .single();

    if (error && error.message && (error.message.includes('custom_banks') || error.message.includes('schema cache') || error.message.includes('column'))) {
      const retryUpdates = { ...updates };
      delete (retryUpdates as any).custom_banks;
      const retry = await (supabase.from('barber_config') as any)
        .update(retryUpdates)
        .eq('id', configId)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error('[updateBarberConfig] Error:', error);
      return { success: false, error: error.message };
    }

    const config = data as BarberConfig;
    if (!config.custom_banks || config.custom_banks.length === 0) {
      config.custom_banks = updates.custom_banks || DEFAULT_CUSTOM_BANKS;
    }

    return { success: true, data: config };
  } catch (err: any) {
    console.error('[updateBarberConfig] Exception:', err);
    return { success: false, error: err.message || 'Error al guardar la configuración.' };
  }
}

/**
 * Fetches all services (active and inactive) for administration
 */
export async function getAllServices(): Promise<Service[]> {
  try {
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .order('price', { ascending: true });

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
}): Promise<{ success: boolean; service?: Service; error?: string }> {
  try {
    const { data, error } = await (supabase.from('services') as any)
      .insert({
        name: newService.name,
        description: newService.description || null,
        duration_minutes: Number(newService.duration_minutes),
        price: Number(newService.price),
        active: newService.active ?? true,
      })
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


