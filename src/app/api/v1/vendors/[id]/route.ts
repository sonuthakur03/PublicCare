import { NextRequest, NextResponse } from 'next/server';
import { VendorModel } from '@/lib/models/vendor.model';
import { authorize, getAuthenticatedUser } from '@/lib/api-auth';
import { VendorBusinessType } from '@/types';

const BUSINESS_TYPES: VendorBusinessType[] = [
  'WASTE_MANAGEMENT',
  'CONSTRUCTION',
  'PLUMBING',
  'ELECTRICAL',
  'SANITATION',
  'ENVIRONMENTAL',
  'OTHER',
];

export async function GET(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const vendor = await VendorModel.getById(id);
    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    if (!vendor.isApproved) {
      const currentUser = await getAuthenticatedUser(request);
      const isOwner = currentUser?.id === vendor.userId;
      const isAdmin =
        currentUser?.role === 'municipality_admin' || currentUser?.role === 'superadmin';

      if (!isOwner && !isAdmin) {
        return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
      }
    }

    return NextResponse.json({ success: true, vendor, data: vendor }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const auth = await authorize(request);
    if (!auth.user) return auth.error;

    const vendor = await VendorModel.getById(id);
    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    // Check permissions
    const isOwner = auth.user.id === vendor.userId;
    const isSuperAdmin = auth.user.role === 'superadmin';
    if (!isOwner && !isSuperAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const updateData: any = {};

    if (body.companyName !== undefined) {
      if (
        typeof body.companyName !== 'string' ||
        body.companyName.trim().length < 2 ||
        body.companyName.trim().length > 160
      ) {
        return NextResponse.json({ error: 'Invalid company name.' }, { status: 400 });
      }
      updateData.companyName = body.companyName.trim();
    }

    if (body.businessType !== undefined) {
      if (!BUSINESS_TYPES.includes(body.businessType)) {
        return NextResponse.json({ error: 'Invalid business type.' }, { status: 400 });
      }
      updateData.businessType = body.businessType;
    }

    if (body.description !== undefined) {
      if (
        typeof body.description !== 'string' ||
        body.description.trim().length < 3 ||
        body.description.trim().length > 2000
      ) {
        return NextResponse.json({ error: 'Invalid vendor description.' }, { status: 400 });
      }
      updateData.description = body.description.trim();
    }

    if (body.contactPhone !== undefined) {
      if (body.contactPhone !== null && typeof body.contactPhone !== 'string') {
        return NextResponse.json({ error: 'Invalid contact phone.' }, { status: 400 });
      }
      const contactPhone = typeof body.contactPhone === 'string' ? body.contactPhone.trim() : '';
      if (contactPhone.length > 40) {
        return NextResponse.json({ error: 'Invalid contact phone.' }, { status: 400 });
      }
      updateData.contactPhone = contactPhone || null;
    }

    if (body.website !== undefined) {
      if (body.website === null || body.website === '') {
        updateData.website = null;
      } else if (typeof body.website === 'string') {
        try {
          const parsed = new URL(body.website.trim());
          if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
          updateData.website = parsed.toString();
        } catch {
          return NextResponse.json({ error: 'website must be a valid HTTP(S) URL.' }, { status: 400 });
        }
      } else {
        return NextResponse.json({ error: 'Invalid website.' }, { status: 400 });
      }
    }

    if (body.logoUrl !== undefined) {
      if (body.logoUrl === null || body.logoUrl === '') {
        updateData.logoUrl = null;
      } else if (typeof body.logoUrl === 'string') {
        try {
          const parsed = new URL(body.logoUrl.trim());
          if (parsed.protocol !== 'https:') throw new Error('not https');
          updateData.logoUrl = parsed.toString();
        } catch {
          return NextResponse.json({ error: 'logoUrl must be a valid HTTPS URL.' }, { status: 400 });
        }
      } else {
        return NextResponse.json({ error: 'Invalid logoUrl.' }, { status: 400 });
      }
    }

    if (body.locationLat !== undefined) {
      const locationLat = Number(body.locationLat);
      if (!Number.isFinite(locationLat) || locationLat < -90 || locationLat > 90) {
        return NextResponse.json({ error: 'Invalid latitude.' }, { status: 400 });
      }
      updateData.locationLat = locationLat;
    }

    if (body.locationLng !== undefined) {
      const locationLng = Number(body.locationLng);
      if (!Number.isFinite(locationLng) || locationLng < -180 || locationLng > 180) {
        return NextResponse.json({ error: 'Invalid longitude.' }, { status: 400 });
      }
      updateData.locationLng = locationLng;
    }

    if (body.address !== undefined) {
      if (
        typeof body.address !== 'string' ||
        body.address.trim().length < 3 ||
        body.address.trim().length > 300
      ) {
        return NextResponse.json({ error: 'Invalid address.' }, { status: 400 });
      }
      updateData.address = body.address.trim();
    }

    if (body.serviceRadius !== undefined) {
      const serviceRadius = Number(body.serviceRadius);
      if (!Number.isFinite(serviceRadius) || serviceRadius <= 0 || serviceRadius > 100) {
        return NextResponse.json({ error: 'Invalid service radius.' }, { status: 400 });
      }
      updateData.serviceRadius = serviceRadius;
    }

    if (isSuperAdmin && body.isApproved !== undefined) {
      updateData.isApproved = Boolean(body.isApproved);
    }

    const updatedVendor = await VendorModel.update(id, updateData);
    return NextResponse.json({ success: true, vendor: updatedVendor, data: updatedVendor }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const auth = await authorize(request, ['superadmin']);
    if (!auth.user) return auth.error;

    const vendor = await VendorModel.getById(id);
    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    const deleted = await VendorModel.delete(id);
    if (deleted) {
      return NextResponse.json({ success: true, message: 'Vendor removed' }, { status: 200 });
    } else {
      return NextResponse.json({ error: 'Failed to remove vendor' }, { status: 500 });
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
