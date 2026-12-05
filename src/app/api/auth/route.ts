import { NextRequest, NextResponse } from 'next/server';
import { authSession } from '@/lib/auth';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '@/lib/jwt';
import { getAuthenticatedUser } from '@/lib/api-auth';
import { getClientIp, rateLimit } from '@/lib/rate-limit';
import { UserModel } from '@/lib/models/user.model';
import { VendorBusinessType } from '@/types';

const ACCESS_COOKIE_MAX_AGE = 15 * 60;
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

const VENDOR_BUSINESS_TYPES: VendorBusinessType[] = [
  'WASTE_MANAGEMENT',
  'CONSTRUCTION',
  'PLUMBING',
  'ELECTRICAL',
  'SANITATION',
  'ENVIRONMENTAL',
  'OTHER',
];

function cookieOptions(maxAge?: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

function setAuthCookies(response: NextResponse, accessToken: string, refreshToken: string) {
  response.cookies.set('cp_access_token', accessToken, cookieOptions(ACCESS_COOKIE_MAX_AGE));
  response.cookies.set('cp_refresh_token', refreshToken, cookieOptions(REFRESH_COOKIE_MAX_AGE));
}

function clearAuthCookies(response: NextResponse) {
  response.cookies.set('cp_access_token', '', cookieOptions(0));
  response.cookies.set('cp_refresh_token', '', cookieOptions(0));
}

function validateEmail(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) return null;
  return normalized;
}

function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string') return null;
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) return null;
  return password;
}

function validateName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 120) return null;
  return trimmed;
}

function tooManyRequests(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: 'Too many attempts. Please try again later.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
  );
}

// GET /api/auth - Retrieve current authenticated user from the signed cookie or Bearer token
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    return NextResponse.json({ success: true, user }, { status: 200 });
  } catch (error) {
    console.error('Error in GET /api/auth:', error);
    return NextResponse.json({ success: true, user: null }, { status: 200 });
  }
}

// POST /api/auth - Login, register, refresh, or logout
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action } = body;
    const ip = getClientIp(request);

    const authLimit = rateLimit(`auth:${action}:${ip}`, 10, 15 * 60 * 1000);
    if (!authLimit.allowed) {
      return tooManyRequests(authLimit.retryAfterSeconds);
    }

    // 1. LOGOUT
    if (action === 'LOGOUT') {
      const response = NextResponse.json({ success: true, message: 'Logged out successfully.' });
      clearAuthCookies(response);
      return response;
    }

    // 2. REFRESH SESSION
    if (action === 'REFRESH') {
      const refreshToken = request.cookies.get('cp_refresh_token')?.value;
      const payload = refreshToken ? verifyRefreshToken(refreshToken) : null;

      if (!payload) {
        const response = NextResponse.json({ error: 'Session expired. Please sign in again.' }, { status: 401 });
        clearAuthCookies(response);
        return response;
      }

      const user = await UserModel.findById(payload.userId);
      if (!user) {
        const response = NextResponse.json({ error: 'Account no longer exists.' }, { status: 401 });
        clearAuthCookies(response);
        return response;
      }

      const response = NextResponse.json({ success: true, user });
      setAuthCookies(response, generateAccessToken(user), generateRefreshToken(user));
      return response;
    }

    // 3. LOGIN
    if (action === 'LOGIN') {
      const email = validateEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : null;

      if (!email || !password || password.length > MAX_PASSWORD_LENGTH) {
        return NextResponse.json({ error: 'Invalid email or password credentials.' }, { status: 401 });
      }

      const loginLimit = rateLimit(`login:${email}:${ip}`, 8, 15 * 60 * 1000);
      if (!loginLimit.allowed) {
        return tooManyRequests(loginLimit.retryAfterSeconds);
      }

      try {
        const result = await authSession.login(email, password);
        const response = NextResponse.json({
          success: true,
          message: `Welcome back, ${result.user.name}!`,
          user: result.user,
        });
        setAuthCookies(response, result.accessToken, result.refreshToken);
        return response;
      } catch {
        return NextResponse.json({ error: 'Invalid email or password credentials.' }, { status: 401 });
      }
    }

    // 4. REGISTER CITIZEN
    if (action === 'REGISTER_CITIZEN') {
      const name = validateName(body.name);
      const email = validateEmail(body.email);
      const password = validatePassword(body.password);

      if (!name || !email || !password) {
        return NextResponse.json(
          {
            error: `Name, a valid email, and a password of ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters are required.`,
          },
          { status: 400 }
        );
      }

      const result = await authSession.registerCitizen(name, email, password);

      const response = NextResponse.json(
        { success: true, message: 'Citizen account successfully created!', user: result.user },
        { status: 201 }
      );
      setAuthCookies(response, result.accessToken, result.refreshToken);
      return response;
    }

    // 5. REGISTER VENDOR
    if (action === 'REGISTER_VENDOR') {
      const name = validateName(body.name);
      const email = validateEmail(body.email);
      const password = validatePassword(body.password);
      const companyName = validateName(body.companyName);
      const businessType = typeof body.businessType === 'string' ? body.businessType.trim() : '';
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      const address = typeof body.address === 'string' ? body.address.trim() : '';
      const locationLat = Number(body.locationLat);
      const locationLng = Number(body.locationLng);
      const serviceRadius =
        body.serviceRadius === undefined || body.serviceRadius === null
          ? 5
          : Number(body.serviceRadius);

      if (
        !name ||
        !email ||
        !password ||
        !companyName ||
        !VENDOR_BUSINESS_TYPES.includes(businessType as VendorBusinessType) ||
        description.length < 3 ||
        description.length > 2000 ||
        address.length < 3 ||
        address.length > 300 ||
        !Number.isFinite(locationLat) ||
        locationLat < -90 ||
        locationLat > 90 ||
        !Number.isFinite(locationLng) ||
        locationLng < -180 ||
        locationLng > 180 ||
        !Number.isFinite(serviceRadius) ||
        serviceRadius <= 0 ||
        serviceRadius > 100
      ) {
        return NextResponse.json({ error: 'Required fields missing or invalid.' }, { status: 400 });
      }

      let website: string | undefined;
      if (typeof body.website === 'string' && body.website.trim()) {
        try {
          const parsed = new URL(body.website.trim());
          if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
          website = parsed.toString();
        } catch {
          return NextResponse.json({ error: 'Website must be a valid HTTP(S) URL.' }, { status: 400 });
        }
      }

      const rawContactPhone =
        typeof body.contactPhone === 'string' ? body.contactPhone.trim() : '';
      if (rawContactPhone.length > 40) {
        return NextResponse.json({ error: 'Invalid contact phone.' }, { status: 400 });
      }
      const contactPhone = rawContactPhone || undefined;

      const result = await authSession.registerVendor({
        name,
        email,
        password,
        companyName,
        businessType,
        description,
        contactPhone,
        website,
        locationLat,
        locationLng,
        address,
        serviceRadius,
      });

      const response = NextResponse.json(
        {
          success: true,
          message: 'Vendor account created! Awaiting approval.',
          user: result.user,
        },
        { status: 201 }
      );
      setAuthCookies(response, result.accessToken, result.refreshToken);
      return response;
    }

    // 6. REGISTER NGO (disabled in production unless explicitly enabled)
    if (action === 'REGISTER_NGO') {
      const allowPublicNgoRegistration =
        process.env.NODE_ENV !== 'production' || process.env.ALLOW_PUBLIC_NGO_REGISTRATION === 'true';

      if (!allowPublicNgoRegistration) {
        return NextResponse.json(
          { error: 'Public NGO registration is disabled. Contact a platform administrator.' },
          { status: 403 }
        );
      }

      const name = validateName(body.name);
      const email = validateEmail(body.email);
      const password = validatePassword(body.password);
      const organizationName = validateName(body.organizationName);
      const registrationNumber =
        typeof body.registrationNumber === 'string' ? body.registrationNumber.trim() : undefined;

      if (!name || !email || !password || !organizationName) {
        return NextResponse.json(
          { error: 'Name, email, password, and a valid Organization Name are required.' },
          { status: 400 }
        );
      }

      if (registrationNumber && registrationNumber.length > 100) {
        return NextResponse.json({ error: 'Invalid registration number.' }, { status: 400 });
      }

      const result = await authSession.registerNgo({
        name,
        email,
        password,
        organizationName,
        registrationNumber,
      });

      const response = NextResponse.json(
        { success: true, message: 'NGO Research account successfully created!', user: result.user },
        { status: 201 }
      );
      setAuthCookies(response, result.accessToken, result.refreshToken);
      return response;
    }

    return NextResponse.json({ error: 'Invalid auth action specified.' }, { status: 400 });
  } catch (error: any) {
    const message =
      error?.code === 'P2002'
        ? 'An account with this email address already exists.'
        : error?.message || 'Authentication error.';
    const status = message.includes('already exists') ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
