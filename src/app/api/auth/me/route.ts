import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const sessionCookie = request.cookies.get('barber_session')?.value;

  if (!sessionCookie) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  try {
    const jsonStr = Buffer.from(sessionCookie, 'base64').toString('utf-8');
    const session = JSON.parse(jsonStr);

    return NextResponse.json({
      authenticated: true,
      admin: session,
    });
  } catch (err) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
}

