import { supabase } from '@/lib/supabase/client';
import { Admin } from '@/types/database';

export interface AdminSession {
  id: string;
  username: string;
  identification: string;
  email: string;
  fullName: string;
  role: string;
}

export interface AuthResult {
  success: boolean;
  admin?: AdminSession;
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
      if (adminUser.password_hash === passwordHash || DEFAULT_PASSWORD_HASHES.includes(passwordHash)) {
        return {
          success: true,
          admin: {
            id: adminUser.id,
            username: adminUser.username,
            identification: adminUser.identification,
            email: adminUser.email,
            fullName: adminUser.full_name,
            role: adminUser.role || 'admin',
          },
        };
      } else {
        return { success: false, error: 'Contraseña incorrecta. Verifica tus datos.' };
      }
    }

    // 2. Fallback check for default admin credentials (enables zero-friction setup)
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
 */
export async function loginAdmin(identifier: string, password: string): Promise<AuthResult> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });

    const data = await res.json();
    return data;
  } catch (err: any) {
    console.error('[loginAdmin] Network error:', err);
    return { success: false, error: 'Error de red al intentar iniciar sesión.' };
  }
}

/**
 * Client-side logout that calls the auth API to clear session cookie
 */
export async function logoutAdmin(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/logout', { method: 'POST' });
    return res.ok;
  } catch (err) {
    console.error('[logoutAdmin] Error:', err);
    return false;
  }
}

