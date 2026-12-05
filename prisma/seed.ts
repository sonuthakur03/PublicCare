
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';

/**
 * PublicCare Production Database Seed
 *
 * Creates:
 * - Superadmin
 * - Municipal Administrator
 * - NGO
 * - Citizen
 * - Vendor
 *
 * All account credentials and supplied profile details
 * are loaded from environment variables.
 */

function requiredEnv(key: string, trim = true): string {
  const value = process.env[key];

  if (value === undefined || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${key}`);
  }

  return trim ? value.trim() : value;
}

function requiredNumber(key: string): number {
  const value = requiredEnv(key);
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    throw new Error(`${key} must be a valid number.`);
  }

  return parsed;
}

function validateLocation(lat: number, lng: number): void {
  if (lat < -90 || lat > 90) {
    throw new Error('VENDOR_LOCATION_LAT must be between -90 and 90.');
  }

  if (lng < -180 || lng > 180) {
    throw new Error('VENDOR_LOCATION_LNG must be between -180 and 180.');
  }
}

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

async function main() {
  console.log('Starting PublicCare production seed...');

  // --------------------------------------------------
  // 1. Load account configuration from .env
  // --------------------------------------------------

  const superadmin = {
    name: requiredEnv('SUPERADMIN_NAME'),
    email: requiredEnv('SUPERADMIN_EMAIL').toLowerCase(),
    password: requiredEnv('SUPERADMIN_PASSWORD', false),
  };

  const municipalAdmin = {
    name: requiredEnv('MUNICIPAL_ADMIN_NAME'),
    email: requiredEnv('MUNICIPAL_ADMIN_EMAIL').toLowerCase(),
    password: requiredEnv('MUNICIPAL_ADMIN_PASSWORD', false),
    organizationName: requiredEnv('MUNICIPAL_ADMIN_ORGANIZATION_NAME'),
    registrationNumber: requiredEnv('MUNICIPAL_ADMIN_REGISTRATION_NUMBER'),
  };

  const ngo = {
    name: requiredEnv('NGO_NAME'),
    email: requiredEnv('NGO_EMAIL').toLowerCase(),
    password: requiredEnv('NGO_PASSWORD', false),
    organizationName: requiredEnv('NGO_ORGANIZATION_NAME'),
    registrationNumber: requiredEnv('NGO_REGISTRATION_NUMBER'),
  };

  const citizen = {
    name: requiredEnv('CITIZEN_NAME'),
    email: requiredEnv('CITIZEN_EMAIL').toLowerCase(),
    password: requiredEnv('CITIZEN_PASSWORD', false),
  };

  const vendor = {
    name: requiredEnv('VENDOR_NAME'),
    email: requiredEnv('VENDOR_EMAIL').toLowerCase(),
    password: requiredEnv('VENDOR_PASSWORD', false),
    companyName: requiredEnv('VENDOR_COMPANY_NAME'),
    businessType: requiredEnv('VENDOR_BUSINESS_TYPE'),
    contactPhone: requiredEnv('VENDOR_CONTACT_PHONE'),
    website: requiredEnv('VENDOR_WEBSITE'),
    address: requiredEnv('VENDOR_ADDRESS'),
    locationLat: requiredNumber('VENDOR_LOCATION_LAT'),
    locationLng: requiredNumber('VENDOR_LOCATION_LNG'),
    serviceRadius: requiredNumber('VENDOR_SERVICE_RADIUS_KM'),
  };

  validateLocation(vendor.locationLat, vendor.locationLng);

  if (vendor.serviceRadius <= 0) {
    throw new Error('VENDOR_SERVICE_RADIUS_KM must be greater than zero.');
  }

  // Prevent accidentally assigning the same email to multiple roles.
  const emails = [
    superadmin.email,
    municipalAdmin.email,
    ngo.email,
    citizen.email,
    vendor.email,
  ];

  if (new Set(emails).size !== emails.length) {
    throw new Error('Each account must have a unique email address.');
  }

  // --------------------------------------------------
  // 2. Hash all account passwords
  // --------------------------------------------------

  const [
    superadminHash,
    municipalAdminHash,
    ngoHash,
    citizenHash,
    vendorHash,
  ] = await Promise.all([
    hashPassword(superadmin.password),
    hashPassword(municipalAdmin.password),
    hashPassword(ngo.password),
    hashPassword(citizen.password),
    hashPassword(vendor.password),
  ]);

  // --------------------------------------------------
  // 3. Seed Superadmin
  // --------------------------------------------------

  const superadminUser = await prisma.user.upsert({
    where: { email: superadmin.email },
    update: {
      name: superadmin.name,
      passwordHash: superadminHash,
      role: 'superadmin',
      organizationName: 'PublicCare Platform',
      registrationNumber: 'SYS-001',
    },
    create: {
      id: 'usr-superadmin-1',
      name: superadmin.name,
      email: superadmin.email,
      passwordHash: superadminHash,
      role: 'superadmin',
      organizationName: 'PublicCare Platform',
      registrationNumber: 'SYS-001',
    },
  });

  console.log(`Superadmin ready: ${superadminUser.email}`);

  // --------------------------------------------------
  // 4. Seed Municipal Administrator
  // --------------------------------------------------

  const municipalAdminUser = await prisma.user.upsert({
    where: { email: municipalAdmin.email },
    update: {
      name: municipalAdmin.name,
      passwordHash: municipalAdminHash,
      role: 'municipality_admin',
      organizationName: municipalAdmin.organizationName,
      registrationNumber: municipalAdmin.registrationNumber,
    },
    create: {
      id: 'usr-admin-1',
      name: municipalAdmin.name,
      email: municipalAdmin.email,
      passwordHash: municipalAdminHash,
      role: 'municipality_admin',
      organizationName: municipalAdmin.organizationName,
      registrationNumber: municipalAdmin.registrationNumber,
    },
  });

  console.log(`Municipal admin ready: ${municipalAdminUser.email}`);

  // --------------------------------------------------
  // 5. Seed NGO
  // --------------------------------------------------

  const ngoUser = await prisma.user.upsert({
    where: { email: ngo.email },
    update: {
      name: ngo.name,
      passwordHash: ngoHash,
      role: 'ngo',
      organizationName: ngo.organizationName,
      registrationNumber: ngo.registrationNumber,
    },
    create: {
      id: 'usr-ngo-1',
      name: ngo.name,
      email: ngo.email,
      passwordHash: ngoHash,
      role: 'ngo',
      organizationName: ngo.organizationName,
      registrationNumber: ngo.registrationNumber,
    },
  });

  console.log(`NGO ready: ${ngoUser.email}`);

  // --------------------------------------------------
  // 6. Seed Citizen
  // --------------------------------------------------

  const citizenUser = await prisma.user.upsert({
    where: { email: citizen.email },
    update: {
      name: citizen.name,
      passwordHash: citizenHash,
      role: 'user',
    },
    create: {
      id: 'usr-citizen-1',
      name: citizen.name,
      email: citizen.email,
      passwordHash: citizenHash,
      role: 'user',
    },
  });

  console.log(`Citizen ready: ${citizenUser.email}`);

  // --------------------------------------------------
  // 7. Seed Vendor
  // --------------------------------------------------

  const vendorUser = await prisma.user.upsert({
    where: { email: vendor.email },
    update: {
      name: vendor.name,
      passwordHash: vendorHash,
      role: 'vendor',
      organizationName: vendor.companyName,
      registrationNumber: 'VND-LPT-001',
    },
    create: {
      id: 'usr-vendor-1',
      name: vendor.name,
      email: vendor.email,
      passwordHash: vendorHash,
      role: 'vendor',
      organizationName: vendor.companyName,
      registrationNumber: 'VND-LPT-001',
    },
  });

  console.log(`Vendor ready: ${vendorUser.email}`);

  // --------------------------------------------------
  // 8. Seed Vendor Profile
  // --------------------------------------------------

  const vendorProfile = await prisma.vendor.upsert({
    where: { userId: vendorUser.id },

    update: {
      companyName: vendor.companyName,
      businessType: vendor.businessType,
      description: `${vendor.companyName} - ${vendor.businessType}`,
      contactPhone: vendor.contactPhone,
      website: vendor.website,
      locationLat: vendor.locationLat,
      locationLng: vendor.locationLng,
      address: vendor.address,
      serviceRadius: vendor.serviceRadius,
      isApproved: true,
    },

    create: {
      id: 'vnd-001',
      userId: vendorUser.id,
      companyName: vendor.companyName,
      businessType: vendor.businessType,
      description: `${vendor.companyName} - ${vendor.businessType}`,
      contactPhone: vendor.contactPhone,
      website: vendor.website,
      locationLat: vendor.locationLat,
      locationLng: vendor.locationLng,
      address: vendor.address,
      serviceRadius: vendor.serviceRadius,
      isApproved: true,
    },
  });

  console.log(`Vendor profile ready: ${vendorProfile.companyName}`);

  // --------------------------------------------------
  // 9. Seed Summary
  // --------------------------------------------------

  console.log('\n========================================');
  console.log('PUBLICCARE PRODUCTION SEED COMPLETED');
  console.log('========================================');

  console.table([
    { role: 'Superadmin', email: superadminUser.email },
    { role: 'Municipal Admin', email: municipalAdminUser.email },
    { role: 'NGO', email: ngoUser.email },
    { role: 'Citizen', email: citizenUser.email },
    { role: 'Vendor', email: vendorUser.email },
  ]);

  console.log('\nAll five accounts and the vendor profile are ready.');
}

main()
  .catch((error) => {
    console.error('\nPublicCare seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
