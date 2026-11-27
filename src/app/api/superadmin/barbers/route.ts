import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase/client';
import { ensureBarberInitialized } from '@/services/settings';

function verifySuperAdmin(request: NextRequest): { ok: boolean; error?: string; status?: number } {
  const sessionCookie = request.cookies.get('barber_session')?.value;
  if (!sessionCookie) {
    return { ok: false, error: 'No autenticado', status: 401 };
  }
  try {
    const session = JSON.parse(Buffer.from(sessionCookie, 'base64').toString('utf-8'));
    if (!session?.id || session.role !== 'superadmin') {
      return { ok: false, error: 'Acceso restringido a SuperAdmin', status: 403 };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Sesión inválida', status: 401 };
  }
}

function hashPasswordServer(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

export async function GET(request: NextRequest) {
  const auth = verifySuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { data: adminsData, error } = await (supabase.from('admins') as any)
      .select('id, username, identification, email, full_name, role, slug, subscription_status, subscription_expires_at, plan_name, active, created_at, updated_at')
      .neq('role', 'superadmin')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const { data: configsData } = await (supabase.from('barber_config') as any)
      .select('barber_id, business_name, logo_url, operation_mode, phone');

    const configMap = new Map<string, any>();
    if (Array.isArray(configsData)) {
      for (const cfg of configsData) {
        if (cfg.barber_id) configMap.set(cfg.barber_id, cfg);
      }
    }

    const barbers = (adminsData || []).map((b: any) => {
      const cfg = configMap.get(b.id);
      return {
        ...b,
        business_name: cfg?.business_name || b.full_name,
        logo_url: cfg?.logo_url || null,
        operation_mode: cfg?.operation_mode || 'domicilio',
      };
    });

    return NextResponse.json({ success: true, barbers });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Error interno' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = verifySuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    const {
      full_name,
      business_name,
      email,
      username,
      identification,
      slug,
      password,
      plan_name = 'pro',
      subscription_status = 'active',
      subscription_expires_at,
      active = true,
    } = body;

    if (!full_name?.trim() || !email?.trim() || !identification?.trim() || !password) {
      return NextResponse.json(
        { success: false, error: 'Nombre, correo, identificación y contraseña inicial son obligatorios.' },
        { status: 400 }
      );
    }

    const cleanSlug = (slug || business_name || full_name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const cleanUsername = (username || cleanSlug || email.split('@')[0])
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');

    const passwordHash = hashPasswordServer(password);

    const { data: createdAdmin, error: createErr } = await (supabase.from('admins') as any)
      .insert({
        full_name: full_name.trim(),
        email: email.trim().toLowerCase(),
        username: cleanUsername,
        identification: identification.trim(),
        password_hash: passwordHash,
        role: 'barber',
        slug: cleanSlug,
        plan_name,
        subscription_status,
        subscription_expires_at: subscription_expires_at || null,
        active: Boolean(active),
      })
      .select('id, username, identification, email, full_name, role, slug, subscription_status, subscription_expires_at, plan_name, active, created_at, updated_at')
      .single();

    if (createErr || !createdAdmin) {
      return NextResponse.json(
        { success: false, error: createErr?.message || 'No se pudo crear el barbero (verifica si correo, usuario o slug ya existen).' },
        { status: 400 }
      );
    }

    // Initialize barber_config and default services for the new tenant
    await ensureBarberInitialized(
      createdAdmin.id,
      createdAdmin.full_name,
      business_name?.trim() || createdAdmin.full_name
    );

    return NextResponse.json({
      success: true,
      barber: {
        ...createdAdmin,
        business_name: business_name?.trim() || createdAdmin.full_name,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Error al crear barbero' }, { status: 500 });
  }
}
