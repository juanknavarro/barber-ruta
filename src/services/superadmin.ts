import { SubscriptionStatus } from '@/types/database';

export interface SuperAdminBarber {
  id: string;
  username: string;
  identification: string;
  email: string;
  full_name: string;
  business_name: string;
  logo_url?: string | null;
  operation_mode?: string;
  role: string;
  slug: string | null;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  plan_name: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateBarberPayload {
  full_name: string;
  business_name: string;
  email: string;
  username?: string;
  identification: string;
  slug?: string;
  password: string;
  plan_name: string;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  active?: boolean;
}

export interface UpdateBarberPayload {
  full_name?: string;
  business_name?: string;
  email?: string;
  username?: string;
  identification?: string;
  slug?: string;
  password?: string;
  plan_name?: string;
  subscription_status?: SubscriptionStatus;
  subscription_expires_at?: string | null;
  active?: boolean;
}

export async function listBarbers(): Promise<{ success: boolean; barbers?: SuperAdminBarber[]; error?: string }> {
  try {
    const res = await fetch('/api/superadmin/barbers', { cache: 'no-store' });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || 'Error cargando barberos' };
  }
}

export async function createBarber(payload: CreateBarberPayload): Promise<{ success: boolean; barber?: SuperAdminBarber; error?: string }> {
  try {
    const res = await fetch('/api/superadmin/barbers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || 'Error creando barbero' };
  }
}

export async function updateBarber(
  id: string,
  payload: UpdateBarberPayload
): Promise<{ success: boolean; barber?: SuperAdminBarber; error?: string }> {
  try {
    const res = await fetch(`/api/superadmin/barbers/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || 'Error actualizando barbero' };
  }
}

export async function deleteBarber(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/superadmin/barbers/${id}`, {
      method: 'DELETE',
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || 'Error eliminando barbero' };
  }
}
