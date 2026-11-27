import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = request.cookies.get('barber_session')?.value;

  // Validate session token structure
  let isAuthenticated = false;
  let userRole: string | null = null;

  if (sessionCookie && sessionCookie.length > 20) {
    try {
      const jsonStr = Buffer.from(sessionCookie, 'base64').toString('utf-8');
      const session = JSON.parse(jsonStr);
      if (session && session.id && (session.role || session.username)) {
        isAuthenticated = true;
        userRole = session.role || 'barber';
      }
    } catch {
      isAuthenticated = false;
    }
  }

  // Also verify if a Supabase Auth session cookie exists
  if (!isAuthenticated) {
    const allCookies = request.cookies.getAll();
    const hasSbAuthCookie = allCookies.some(
      (c) => c.name.startsWith('sb-') && c.name.endsWith('-auth-token') && c.value.length > 20
    );
    if (hasSbAuthCookie) {
      isAuthenticated = true;
    }
  }

  // Protected routes: /superadmin (requires role === 'superadmin')
  if (pathname === '/superadmin' || pathname.startsWith('/superadmin/')) {
    if (!isAuthenticated) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (userRole !== 'superadmin') {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  // Protected routes: /dashboard and its sub-paths
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    if (!isAuthenticated) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // If already authenticated and trying to visit /login, redirect by role
  if (pathname === '/login') {
    if (isAuthenticated) {
      const target = userRole === 'superadmin' ? '/superadmin' : '/dashboard';
      return NextResponse.redirect(new URL(target, request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard', '/dashboard/:path*', '/superadmin', '/superadmin/:path*', '/login'],
};
