import { User, UserRole } from '@/types';
import { UserModel } from '../models/user.model';
import { generateAccessToken, generateRefreshToken } from '../jwt';
import bcrypt from 'bcryptjs';
import { createHash, timingSafeEqual } from 'node:crypto';

const BCRYPT_ROUNDS = 12;
const LEGACY_PLAINTEXT_ENABLED =
  process.env.NODE_ENV !== 'production' && process.env.ALLOW_LEGACY_PLAINTEXT_LOGIN !== 'false';

function isBcryptHash(value: string): boolean {
  return /^\$2[aby]\$\d{2}\$/.test(value);
}

function constantTimeEqual(a: string, b: string): boolean {
  const left = createHash('sha256').update(a).digest();
  const right = createHash('sha256').update(b).digest();
  return timingSafeEqual(left, right);
}

export const AuthService = {
  async login(email: string, password: string): Promise<{ user: User; accessToken: string; refreshToken: string }> {
    const found = await UserModel.findByEmail(email);
    if (!found) {
      throw new Error('Invalid email or password credentials.');
    }

    let isMatch = false;

    if (isBcryptHash(found.passwordHash)) {
      try {
        isMatch = await bcrypt.compare(password, found.passwordHash);
      } catch {
        isMatch = false;
      }
    } else if (LEGACY_PLAINTEXT_ENABLED) {
      // Development-only migration path for old seeded rows. This is always
      // disabled in production, even if the flag is accidentally set.
      isMatch = constantTimeEqual(password, found.passwordHash);

      if (isMatch) {
        try {
          const newHashed = await bcrypt.hash(password, BCRYPT_ROUNDS);
          await UserModel.updatePasswordHash(found.id, newHashed);
          console.warn(`⚠️ Upgraded legacy plaintext password for ${found.email} to bcrypt.`);
        } catch (e) {
          console.warn('Failed to auto-upgrade legacy password hash:', e);
        }
      }
    }

    if (!isMatch) {
      throw new Error('Invalid email or password credentials.');
    }

    const safeUser: User = {
      id: found.id,
      name: found.name,
      email: found.email,
      role: found.role,
      organizationName: found.organizationName,
      registrationNumber: found.registrationNumber,
      createdAt: found.createdAt,
    };

    return {
      user: safeUser,
      accessToken: generateAccessToken(safeUser),
      refreshToken: generateRefreshToken(safeUser)
    };
  },

  async registerCitizen(data: { name: string; email: string; password: string }): Promise<{ user: User; accessToken: string; refreshToken: string }> {
    const existing = await UserModel.findByEmail(data.email);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const hashedPassword = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    const user = await UserModel.createCitizen({
      name: data.name,
      email: data.email,
      passwordHash: hashedPassword
    });

    return {
      user,
      accessToken: generateAccessToken(user),
      refreshToken: generateRefreshToken(user)
    };
  },

  async registerNgo(data: { name: string; email: string; password: string; organizationName: string; registrationNumber?: string }): Promise<{ user: User; accessToken: string; refreshToken: string }> {
    const existing = await UserModel.findByEmail(data.email);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const hashedPassword = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    const user = await UserModel.createNgoUser({
      name: data.name,
      email: data.email,
      passwordHash: hashedPassword,
      organizationName: data.organizationName,
      registrationNumber: data.registrationNumber
    });

    return {
      user,
      accessToken: generateAccessToken(user),
      refreshToken: generateRefreshToken(user)
    };
  },

  async registerVendor(data: { name: string; email: string; password: string; companyName: string; businessType: string; description: string; contactPhone?: string; website?: string; locationLat: number; locationLng: number; address: string; serviceRadius?: number }): Promise<{ user: User; accessToken: string; refreshToken: string }> {
    const existing = await UserModel.findByEmail(data.email);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const hashedPassword = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    const user = await UserModel.createVendorUser({
      name: data.name,
      email: data.email,
      passwordHash: hashedPassword,
      organizationName: data.companyName
    });

    const { VendorModel } = await import('../models/vendor.model');
    await VendorModel.create(user.id, {
      companyName: data.companyName,
      businessType: data.businessType,
      description: data.description,
      contactPhone: data.contactPhone,
      website: data.website,
      locationLat: data.locationLat,
      locationLng: data.locationLng,
      address: data.address,
      serviceRadius: data.serviceRadius || 5.0
    });

    return {
      user,
      accessToken: generateAccessToken(user),
      refreshToken: generateRefreshToken(user)
    };
  },

  async createAdminUser(creatorRole: UserRole, data: { name: string; email: string; password: string; role?: UserRole }): Promise<User> {
    const existing = await UserModel.findByEmail(data.email);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const hashedPassword = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    return await UserModel.createAdminUser(creatorRole, {
      name: data.name,
      email: data.email,
      passwordHash: hashedPassword,
      role: data.role
    });
  }
};
