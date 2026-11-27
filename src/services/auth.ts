import { supabase } from '@/lib/supabase/client';
import { LICENSE_MODE } from '@/lib/brand';

export interface AdminSession {
  id: string;
  username: string;
  identification: string;
  email: string;
  fullName: string;
  role: string;
  slug?: string | null;
}

export interface AuthResult {
  success: boolean;
  admin?: AdminSession;
  redirectTo?: string;
  error?: string;
}

/**
 * Computes SHA-256 hash in hex format using Web Crypto API (browser & modern Node)
 */
export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Known default credentials for seamless setup and fallback
const DEFAULT_ADMIN: AdminSession = {
  id: 'default-admin-01',
  username: 'barbero',
  identification: '123456789',
  email: 'admin@barberruta.com',
  fullName: 'Carlos "El Mago" Mendoza',
  role: 'admin',
};

const DEFAULT_PASSWORD_HASHES = [
  '3526d715181acb9431c71f2f1d689233abffc2064c1abdd1380178d482bb55d3', // 'BarberRuta2026!'
  'dd5b9f55350bf6b19a25746eb6534fd3022406e8dc297e96951ebd2c35e3a545', // 'barbero123'
];

/**
 * Validates admin credentials against Supabase 'admins' table
 * Supports login by:
 * - Username (e.g. 'barbero')
 * - Identification / Cédula (e.g. '123456789')
 * - Email (e.g. 'admin@barberruta.com')
 */
export async function authenticateAdmin(
  identifier: string,
  password: string
): Promise<AuthResult> {
  const cleanId = identifier.trim();
  if (!cleanId || !password) {
    return { success: false, error: 'Por favor ingresa tu identificador y contraseña.' };
  }

  try {
    const passwordHash = await hashPassword(password);

    // 1. Try querying Supabase admins table
    const { data: adminUser, error } = await (supabase.from('admins') as any)
      .select('*')
      .or(`email.ilike.${cleanId},username.ilike.${cleanId},identification.eq.${cleanId}`)
      .limit(1)
      .maybeSingle();

    if (!error && adminUser) {
      if (adminUser.password_hash !== passwordHash) {
        return { success: false, error: 'Contraseña incorrecta. Verifica tus datos.' };
      }

      if (adminUser.active === false) {
        return {
          success: false,
          error: 'Tu cuenta se encuentra desactivada. Contacta al administrador.',
        };
      }

      const userRole = adminUser.role || 'barber';
      if (userRole !== 'superadmin' && LICENSE_MODE !== 'DEDICATED') {
        if (adminUser.subscription_status === 'suspended') {
          return {
            success: false,
            error: 'Tu suscripción está suspendida. Contacta a soporte para reactivar tu cuenta.',
          };
        }

        if (
          adminUser.subscription_expires_at &&
          new Date(adminUser.subscription_expires_at) < new Date()
        ) {
          return {
            success: false,
            error: 'Tu suscripción ha vencido. Renueva tu plan para continuar operando.',
          };
        }
      }

      return {
        success: true,
        admin: {
          id: adminUser.id,
          username: adminUser.username,
          identification: adminUser.identification,
          email: adminUser.email,
          fullName: adminUser.full_name,
          role: userRole,
          slug: adminUser.slug || null,
        },
      };
    }

    // 2. Offline / empty-DB fallback ONLY when Supabase failed or has no admins
    const { count: totalAdmins } = await (supabase.from('admins') as any)
      .select('id', { count: 'exact', head: true });

    if (error || totalAdmins === 0 || totalAdmins === null) {
      const isDefaultId =
        cleanId.toLowerCase() === DEFAULT_ADMIN.username.toLowerCase() ||
        cleanId === DEFAULT_ADMIN.identification ||
        cleanId.toLowerCase() === DEFAULT_ADMIN.email.toLowerCase();

      const isDefaultPassword =
        password === 'BarberRuta2026!' ||
        password === 'barbero123' ||
        DEFAULT_PASSWORD_HASHES.includes(passwordHash);

      if (isDefaultId && isDefaultPassword) {
        return {
          success: true,
          admin: DEFAULT_ADMIN,
        };
      }
    }

    return {
      success: false,
      error: 'No encontramos ningún barbero registrado con ese correo, usuario o cédula.',
    };
  } catch (err: any) {
    console.error('[authenticateAdmin] Error:', err);
    return { success: false, error: 'Error de conexión al autenticar.' };
  }
}

/**
 * Client-side login that calls the auth API to set the HTTP-only session cookie
 * and syncs session with Supabase Auth when available.
 */
export async function loginAdmin(identifier: string, password: string): Promise<AuthResult> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });

    const data: AuthResult = await res.json();

    if (data.success && data.admin) {
      // Also establish Supabase Auth session if user exists in Supabase Auth
      if (data.admin.email) {
        try {
          await supabase.auth.signInWithPassword({
            email: data.admin.email,
            password: password,
          });
        } catch {
          // Ignore if Supabase Auth credentials don't match custom admin table
        }
      }
    }

    return data;
  } catch (err: any) {
    console.error('[loginAdmin] Network error:', err);
    return { success: false, error: 'Error de red al intentar iniciar sesión.' };
  }
}

/**
 * Client-side logout that calls the auth API to clear session cookie,
 * signs out of Supabase Auth, and purges all client session caches.
 */
export async function logoutAdmin(): Promise<boolean> {
  try {
    // 1. Sign out of Supabase Auth
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.warn('[logoutAdmin] Supabase signOut error:', e);
    }

    // 2. Clear server cookie
    const res = await fetch('/api/auth/logout', { method: 'POST' });

    // 3. Clear client caches
    if (typeof window !== 'undefined') {
      localStorage.removeItem('barber_session');
      sessionStorage.removeItem('barber_session');
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('sb-') || key.includes('supabase.auth'))) {
            localStorage.removeItem(key);
          }
        }
      } catch {
        // Ignore cache cleanup errors
      }
    }

    return res.ok;
  } catch (err) {
    console.error('[logoutAdmin] Error:', err);
    return false;
  }
}

/**
 * Validates whether the admin is authenticated.
 * Checks both Supabase Auth session (supabase.auth.getSession()) and
 * the server-validated HTTP-only session cookie.
 */
export async function checkAdminSession(): Promise<boolean> {
  try {
    // 1. Check Supabase Auth session first
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session && session.user) {
      return true;
    }

    // 2. Check HTTP-only cookie via /api/auth/me
    const res = await fetch('/api/auth/me', {
      headers: { 'Cache-Control': 'no-cache' },
    });

    if (res.ok) {
      const data = await res.json();
      return Boolean(data.authenticated);
    }

    return false;
  } catch (err) {
    console.warn('[checkAdminSession] Exception verifying session:', err);
    return false;
  }
}

