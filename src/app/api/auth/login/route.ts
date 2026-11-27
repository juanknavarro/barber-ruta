import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/services/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { identifier, password } = body;

    const result = await authenticateAdmin(identifier, password);

    if (!result.success || !result.admin) {
      return NextResponse.json(
        { success: false, error: result.error || 'Credenciales inválidas' },
        { status: 401 }
      );
    }

    // Prepare session token
    const sessionData = {
      id: result.admin.id,
      username: result.admin.username,
      identification: result.admin.identification,
      email: result.admin.email,
      fullName: result.admin.fullName,
      role: result.admin.role,
      slug: result.admin.slug || null,
      issuedAt: Date.now(),
    };

    const redirectTo = result.admin.role === 'superadmin' ? '/superadmin' : '/dashboard';
    const sessionToken = Buffer.from(JSON.stringify(sessionData)).toString('base64');

    const response = NextResponse.json({
      success: true,
      admin: result.admin,
      redirectTo,
    });

    // Set secure HTTP-only cookie (7 days duration)
    response.cookies.set({
      name: 'barber_session',
      value: sessionToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return response;
  } catch (err: any) {
    console.error('[API /auth/login] Error:', err);
    return NextResponse.json(
      { success: false, error: 'Error interno al procesar el inicio de sesión.' },
      { status: 500 }
    );
  }
}

