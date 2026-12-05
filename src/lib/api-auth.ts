import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from './jwt';
import { UserModel } from './models/user.model';
import { User, UserRole } from '@/types';

export type AuthResult =
  | { user: User; error: null }
  | { user: null; error: NextResponse };

export function getRequestToken(request: NextRequest): string | null {
  const cookieToken = request.cookies.get('cp_access_token')?.value;
  if (cookieToken) return cookieToken;

  const authorization = request.headers.get('authorization');
  if (!authorization) return null;

  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Resolve the authenticated user from the signed session token and verify the
 * account still exists in the database. This prevents deleted/deactivated
 * accounts and stale role tokens from being trusted.
 */
export async function getAuthenticatedUser(request: NextRequest): Promise<User | null> {
  const token = getRequestToken(request);
  if (!token) return null;

  const payload = verifyToken(token);
  if (!payload) return null;

  return await UserModel.findById(payload.userId);
}

export async function authorize(
  request: NextRequest,
  allowedRoles?: UserRole[]
): Promise<AuthResult> {
  const user = await getAuthenticatedUser(request);

  if (!user) {
    return {
      user: null,
      error: NextResponse.json(
        { error: 'UNAUTHORIZED: A valid signed-in session is required.' },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      user: null,
      error: NextResponse.json(
        { error: 'FORBIDDEN: Your role does not permit this action.' },
        { status: 403 }
      ),
    };
  }

  return { user, error: null };
}
