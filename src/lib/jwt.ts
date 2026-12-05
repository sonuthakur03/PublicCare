import { User } from '@/types';
import jwt from 'jsonwebtoken';

const MIN_SECRET_LENGTH = 32;
const DEV_ACCESS_FALLBACK = 'publiccare-development-only-access-secret-change-me';
const DEV_REFRESH_FALLBACK = 'publiccare-development-only-refresh-secret-change-me';

export interface JwtPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
  tokenType?: 'access' | 'refresh';
  exp?: number;
}

function readSecret(envName: string, devFallback: string): string {
  const value = process.env[envName];

  if (value && value.length >= MIN_SECRET_LENGTH) {
    return value;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `${envName} must be set to a random string of at least ${MIN_SECRET_LENGTH} characters in production.`
    );
  }

  if (value) {
    console.warn(`⚠️ ${envName} is shorter than ${MIN_SECRET_LENGTH} characters. Using it only for development.`);
    return value;
  }

  console.warn(`⚠️ ${envName} is not set. Using an insecure development-only fallback.`);
  return devFallback;
}

function accessSecret(): string {
  return readSecret('JWT_SECRET', DEV_ACCESS_FALLBACK);
}

function refreshSecret(): string {
  return readSecret('JWT_REFRESH_SECRET', DEV_REFRESH_FALLBACK);
}

function buildPayload(user: User, tokenType: 'access' | 'refresh') {
  return {
    userId: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    tokenType,
  };
}

export function generateAccessToken(user: User): string {
  return jwt.sign(buildPayload(user, 'access'), accessSecret(), {
    expiresIn: '15m',
    algorithm: 'HS256',
  });
}

export function generateRefreshToken(user: User): string {
  return jwt.sign(buildPayload(user, 'refresh'), refreshSecret(), {
    expiresIn: '7d',
    algorithm: 'HS256',
  });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    const payload = jwt.verify(token, accessSecret(), { algorithms: ['HS256'] }) as JwtPayload;
    if (payload.tokenType === 'refresh') return null;
    return payload;
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): JwtPayload | null {
  try {
    const payload = jwt.verify(token, refreshSecret(), { algorithms: ['HS256'] }) as JwtPayload;
    if (payload.tokenType !== 'refresh') return null;
    return payload;
  } catch {
    return null;
  }
}
