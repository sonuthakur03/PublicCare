import { NextRequest, NextResponse } from 'next/server';
import { AdModel } from '@/lib/models/ad.model';
import { VendorModel } from '@/lib/models/vendor.model';
import { authorize, getAuthenticatedUser } from '@/lib/api-auth';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const placement = searchParams.get('placement') || undefined;
    const vendorId = searchParams.get('vendorId') || undefined;
    const active = searchParams.get('active');

    if (placement && !['FEED', 'SIDEBAR', 'BANNER', 'ALL'].includes(placement)) {
      return NextResponse.json({ error: 'Invalid ad placement.' }, { status: 400 });
    }

    const filters: any = {};
    if (placement) filters.placement = placement;
    if (vendorId) filters.vendorId = vendorId;

    if (active === 'true') {
      filters.isActive = true;
      filters.isApproved = true;
      filters.activeAt = new Date();
    } else {
      const currentUser = await getAuthenticatedUser(request);

      if (!currentUser) {
        filters.isActive = true;
        filters.isApproved = true;
      } else if (currentUser.role === 'vendor') {
        const vendor = await VendorModel.getByUserId(currentUser.id);
        if (!vendor) {
          return NextResponse.json({ success: true, ads: [], data: [] }, { status: 200 });
        }
        if (vendorId && vendorId !== vendor.id) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        filters.vendorId = vendor.id;
      } else if (currentUser.role !== 'municipality_admin' && currentUser.role !== 'superadmin') {
        filters.isActive = true;
        filters.isApproved = true;
      }
    }

    const ads = await AdModel.getAll(filters);

    return NextResponse.json({ success: true, ads, data: ads }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authorize(request, ['vendor']);
    if (!auth.user) return auth.error;

    const vendor = await VendorModel.getByUserId(auth.user.id);
    if (!vendor) return NextResponse.json({ error: 'Vendor profile not found' }, { status: 404 });
    if (!vendor.isApproved) {
      return NextResponse.json(
        { error: 'Your vendor account is awaiting administrator approval.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { title, description, imageUrl, linkUrl, placement, startDate, endDate } = body;

    if (
      typeof title !== 'string' ||
      title.trim().length < 3 ||
      title.trim().length > 160 ||
      typeof description !== 'string' ||
      description.trim().length < 3 ||
      description.trim().length > 2000
    ) {
      return NextResponse.json({ error: 'Title and description are required.' }, { status: 400 });
    }

    if (placement && !['FEED', 'SIDEBAR', 'BANNER', 'ALL'].includes(placement)) {
      return NextResponse.json({ error: 'Invalid ad placement.' }, { status: 400 });
    }

    let safeImageUrl: string | undefined;
    if (typeof imageUrl === 'string' && imageUrl.trim()) {
      try {
        const parsed = new URL(imageUrl.trim());
        if (parsed.protocol !== 'https:') throw new Error('not https');
        safeImageUrl = parsed.toString();
      } catch {
        return NextResponse.json({ error: 'imageUrl must be a valid HTTPS URL.' }, { status: 400 });
      }
    }

    let safeLinkUrl: string | undefined;
    if (typeof linkUrl === 'string' && linkUrl.trim()) {
      try {
        const parsed = new URL(linkUrl.trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
        safeLinkUrl = parsed.toString();
      } catch {
        return NextResponse.json({ error: 'linkUrl must be a valid HTTP(S) URL.' }, { status: 400 });
      }
    }

    const parsedStartDate = startDate ? new Date(startDate) : new Date();
    const parsedEndDate = endDate ? new Date(endDate) : undefined;
    if (isNaN(parsedStartDate.getTime()) || (parsedEndDate && isNaN(parsedEndDate.getTime()))) {
      return NextResponse.json({ error: 'Invalid ad date range.' }, { status: 400 });
    }

    const newAd = await AdModel.create(vendor.id, {
      title: title.trim(),
      description: description.trim(),
      imageUrl: safeImageUrl,
      linkUrl: safeLinkUrl,
      placement: placement || 'FEED',
      startDate: parsedStartDate,
      endDate: parsedEndDate
    });

    return NextResponse.json({ success: true, ad: newAd, data: newAd }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
