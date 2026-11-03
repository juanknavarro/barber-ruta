import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = request.cookies.get('barber_session')?.value;

  // Validate session token structure
  let isAuthenticated = false;
  if (sessionCookie && sessionCookie.length > 20) {
    try {
      const jsonStr = Buffer.from(sessionCookie, 'base64').toString('utf-8');
      const session = JSON.parse(jsonStr);
      if (session && session.id && (session.role === 'admin' || session.username)) {
        isAuthenticated = true;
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

  // Protected routes: /dashboard and its sub-paths
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    if (!isAuthenticated) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // If already authenticated and trying to visit /login, redirect to /dashboard
  if (pathname === '/login') {
    if (isAuthenticated) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard', '/dashboard/:path*', '/login'],
};

