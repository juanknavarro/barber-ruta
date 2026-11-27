import { supabase } from '@/lib/supabase/client';
import { Admin } from '@/types/database';

export interface ResolvedTenant {
  barberId: string | null;
  slug: string | null;
  admin: Partial<Admin> | null;
}

/**
 * Resolves the active barber tenant by slug (e.g. ?b=carlos-mago).
 * Falls back to the first active non-superadmin barber if no slug is provided
 * or if the requested slug is not found (ideal for DEDICATED mode or root URL).
 */
export async function resolveBarberTenant(slug?: string | null): Promise<ResolvedTenant> {
  try {
    const cleanSlug = slug?.trim().toLowerCase();

    if (cleanSlug) {
      const { data: bySlug } = await (supabase.from('admins') as any)
        .select('id, username, full_name, role, slug, active, subscription_status, subscription_expires_at, plan_name')
        .eq('slug', cleanSlug)
        .eq('active', true)
        .neq('role', 'superadmin')
        .limit(1)
        .maybeSingle();

      if (bySlug?.id) {
        return {
          barberId: bySlug.id,
          slug: bySlug.slug || cleanSlug,
          admin: bySlug as Partial<Admin>,
        };
      }
    }

    // Fallback to the primary / first active barber
    const { data: primaryBarber } = await (supabase.from('admins') as any)
      .select('id, username, full_name, role, slug, active, subscription_status, subscription_expires_at, plan_name')
      .eq('active', true)
      .neq('role', 'superadmin')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (primaryBarber?.id) {
      return {
        barberId: primaryBarber.id,
        slug: primaryBarber.slug || null,
        admin: primaryBarber as Partial<Admin>,
      };
    }

    return { barberId: null, slug: null, admin: null };
  } catch (err) {
    console.warn('[resolveBarberTenant] Error:', err);
    return { barberId: null, slug: null, admin: null };
  }
}
