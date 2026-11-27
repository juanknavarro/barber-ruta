import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase/client';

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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = verifySuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();

    const adminUpdates: Record<string, any> = {};
    if (body.full_name !== undefined) adminUpdates.full_name = String(body.full_name).trim();
    if (body.email !== undefined) adminUpdates.email = String(body.email).trim().toLowerCase();
    if (body.username !== undefined) adminUpdates.username = String(body.username).trim().toLowerCase();
    if (body.identification !== undefined) adminUpdates.identification = String(body.identification).trim();
    if (body.slug !== undefined) {
      adminUpdates.slug = String(body.slug)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    }
    if (body.plan_name !== undefined) adminUpdates.plan_name = body.plan_name;
    if (body.subscription_status !== undefined) adminUpdates.subscription_status = body.subscription_status;
    if (body.subscription_expires_at !== undefined) adminUpdates.subscription_expires_at = body.subscription_expires_at || null;
    if (body.active !== undefined) adminUpdates.active = Boolean(body.active);
    if (body.password && String(body.password).trim().length > 0) {
      adminUpdates.password_hash = hashPasswordServer(String(body.password));
    }

    const { data: updatedAdmin, error: updateErr } = await (supabase.from('admins') as any)
      .update(adminUpdates)
      .eq('id', id)
      .select('id, username, identification, email, full_name, role, slug, subscription_status, subscription_expires_at, plan_name, active, created_at, updated_at')
      .single();

    if (updateErr || !updatedAdmin) {
      return NextResponse.json(
        { success: false, error: updateErr?.message || 'No se pudo actualizar el barbero.' },
        { status: 400 }
      );
    }

    // Update business_name in barber_config if provided
    if (body.business_name !== undefined && String(body.business_name).trim()) {
      await (supabase.from('barber_config') as any)
        .update({ business_name: String(body.business_name).trim() })
        .eq('barber_id', id);
    }

    return NextResponse.json({
      success: true,
      barber: {
        ...updatedAdmin,
        business_name: body.business_name?.trim() || updatedAdmin.full_name,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Error al actualizar barbero' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = verifySuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await context.params;
    const { error } = await (supabase.from('admins') as any)
      .delete()
      .eq('id', id)
      .neq('role', 'superadmin');

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Error al eliminar barbero' }, { status: 500 });
  }
}
