import { NextRequest, NextResponse } from 'next/server';
import { AdModel } from '@/lib/models/ad.model';
import { VendorModel } from '@/lib/models/vendor.model';
import { authorize } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const ad = await AdModel.getById(id);
    if (!ad) return NextResponse.json({ error: 'Ad not found' }, { status: 404 });
    return NextResponse.json({ success: true, ad }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const auth = await authorize(request);
    if (!auth.user) return auth.error;

    const ad = await AdModel.getById(id);
    if (!ad) return NextResponse.json({ error: 'Ad not found' }, { status: 404 });

    const vendor = await VendorModel.getById(ad.vendorId);

    const isOwner = auth.user.role === 'vendor' && vendor?.userId === auth.user.id;
    const isSuperAdmin = auth.user.role === 'superadmin';

    if (!isOwner && !isSuperAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const updateData: any = {};

    if (isSuperAdmin || isOwner) {
      if (body.title !== undefined) {
        if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.trim().length > 160) {
          return NextResponse.json({ error: 'Invalid ad title.' }, { status: 400 });
        }
        updateData.title = body.title.trim();
      }

      if (body.description !== undefined) {
        if (
          typeof body.description !== 'string' ||
          body.description.trim().length < 3 ||
          body.description.trim().length > 2000
        ) {
          return NextResponse.json({ error: 'Invalid ad description.' }, { status: 400 });
        }
        updateData.description = body.description.trim();
      }

      if (body.imageUrl !== undefined) {
        if (body.imageUrl === null || body.imageUrl === '') {
          updateData.imageUrl = null;
        } else if (typeof body.imageUrl === 'string') {
          try {
            const parsed = new URL(body.imageUrl.trim());
            if (parsed.protocol !== 'https:') throw new Error('not https');
            updateData.imageUrl = parsed.toString();
          } catch {
            return NextResponse.json({ error: 'imageUrl must be a valid HTTPS URL.' }, { status: 400 });
          }
        } else {
          return NextResponse.json({ error: 'Invalid imageUrl.' }, { status: 400 });
        }
      }

      if (body.linkUrl !== undefined) {
        if (body.linkUrl === null || body.linkUrl === '') {
          updateData.linkUrl = null;
        } else if (typeof body.linkUrl === 'string') {
          try {
            const parsed = new URL(body.linkUrl.trim());
            if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
            updateData.linkUrl = parsed.toString();
          } catch {
            return NextResponse.json({ error: 'linkUrl must be a valid HTTP(S) URL.' }, { status: 400 });
          }
        } else {
          return NextResponse.json({ error: 'Invalid linkUrl.' }, { status: 400 });
        }
      }

      if (body.placement !== undefined) {
        if (!['FEED', 'SIDEBAR', 'BANNER', 'ALL'].includes(body.placement)) {
          return NextResponse.json({ error: 'Invalid ad placement.' }, { status: 400 });
        }
        updateData.placement = body.placement;
      }

      if (body.startDate !== undefined) {
        const parsedStartDate = new Date(body.startDate);
        if (isNaN(parsedStartDate.getTime())) {
          return NextResponse.json({ error: 'Invalid ad start date.' }, { status: 400 });
        }
        updateData.startDate = parsedStartDate;
      }

      if (body.endDate !== undefined) {
        if (body.endDate === null || body.endDate === '') {
          updateData.endDate = null;
        } else {
          const parsedEndDate = new Date(body.endDate);
          if (isNaN(parsedEndDate.getTime())) {
            return NextResponse.json({ error: 'Invalid ad end date.' }, { status: 400 });
          }
          updateData.endDate = parsedEndDate;
        }
      }

      if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);
    }

    if (isSuperAdmin && body.isApproved !== undefined) {
      updateData.isApproved = Boolean(body.isApproved);
    }

    const updatedAd = await AdModel.update(id, updateData);
    return NextResponse.json({ success: true, ad: updatedAd }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const body = await request.json();
    
    if (body.action === 'CLICK') {
      const ad = await AdModel.getById(id);
      if (!ad) return NextResponse.json({ error: 'Ad not found' }, { status: 404 });
      
      await AdModel.trackClick(id);
      return NextResponse.json({ success: true }, { status: 200 });
    }

    if (body.action === 'IMPRESSION') {
      await AdModel.trackImpression(id);
      return NextResponse.json({ success: true }, { status: 200 });
    }
    
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const auth = await authorize(request);
    if (!auth.user) return auth.error;

    const ad = await AdModel.getById(id);
    if (!ad) return NextResponse.json({ error: 'Ad not found' }, { status: 404 });

    const vendor = await VendorModel.getById(ad.vendorId);
    const isOwner = auth.user.role === 'vendor' && vendor?.userId === auth.user.id;
    const isSuperAdmin = auth.user.role === 'superadmin';

    if (!isOwner && !isSuperAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await prisma.ad.delete({ where: { id } });
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
