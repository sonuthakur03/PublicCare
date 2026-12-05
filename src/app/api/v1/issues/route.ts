import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedUser } from '@/lib/api-auth';
import { rateLimit } from '@/lib/rate-limit';
import { IssueCategory, IssueStatus } from '@/types';

const ISSUE_CATEGORIES: IssueCategory[] = [
  'GARBAGE_DUMP',
  'SEWAGE_OVERFLOW',
  'WATER_CONTAMINATION',
  'ILLEGAL_DUMPING',
  'PUBLIC_TOILET',
  'DEAD_ANIMAL',
  'OTHER',
];

const ISSUE_STATUSES: IssueStatus[] = ['REPORTED', 'CRITICAL', 'IN_PROGRESS', 'RESOLVED'];

// GET /api/v1/issues
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') as IssueStatus | null;
    const category = searchParams.get('category') as IssueCategory | null;
    const query = searchParams.get('query') || undefined;
    const latStr = searchParams.get('lat');
    const lngStr = searchParams.get('lng');
    const radiusStr = searchParams.get('radius');

    if (status && !ISSUE_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid issue status filter.' }, { status: 400 });
    }

    if (category && !ISSUE_CATEGORIES.includes(category)) {
      return NextResponse.json({ error: 'Invalid issue category filter.' }, { status: 400 });
    }

    // NGO API Key verification if provided
    const apiKeyHeader = request.headers.get('x-api-key');
    let keyInfo = null;
    if (apiKeyHeader) {
      keyInfo = await db.validateNgoApiKey(apiKeyHeader);
      if (!keyInfo) {
        return NextResponse.json(
          { error: 'Invalid or expired x-api-key header provided.' },
          { status: 401 }
        );
      }
    }

    const currentUser = await getAuthenticatedUser(request);
    let issues = await db.getIssues(currentUser, {
      status: status || undefined,
      category: category || undefined,
      query
    });

    if (latStr || lngStr || radiusStr) {
      if (!latStr || !lngStr || !radiusStr) {
        return NextResponse.json(
          { error: 'lat, lng, and radius must be provided together.' },
          { status: 400 }
        );
      }

      const lat = Number(latStr);
      const lng = Number(lngStr);
      const radius = Number(radiusStr);

      if (
        !Number.isFinite(lat) ||
        lat < -90 ||
        lat > 90 ||
        !Number.isFinite(lng) ||
        lng < -180 ||
        lng > 180 ||
        !Number.isFinite(radius) ||
        radius <= 0 ||
        radius > 100
      ) {
        return NextResponse.json({ error: 'Invalid geographic filter values.' }, { status: 400 });
      }
      
      const toRad = (v: number) => (v * Math.PI) / 180;
      const haversine = (lat1: number, lng1: number, lat2: number, lng2: number) => {
        const R = 6371;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lng2 - lng1);
        const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      };

      issues = issues.filter(i => i.locationLat && i.locationLng && haversine(lat, lng, i.locationLat, i.locationLng) <= radius);
    }

    const stats = await db.getStatsSummary();

    const canViewReporterContact =
      Boolean(keyInfo) ||
      currentUser?.role === 'municipality_admin' ||
      currentUser?.role === 'superadmin';

    if (!canViewReporterContact) {
      issues = issues.map((issue) => {
        const sanitized = { ...issue };
        delete sanitized.reporterContact;
        return sanitized;
      });
    }

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      municipality: 'Lalitpur Municipality',
      currentUser,
      authenticatedNgo: keyInfo ? { orgName: keyInfo.orgName, tier: keyInfo.tier } : null,
      stats,
      count: issues.length,
      data: issues
    });
  } catch (error) {
    console.error('Error fetching issues:', error);
    return NextResponse.json({ error: 'Failed to retrieve civic issues.' }, { status: 500 });
  }
}

// POST /api/v1/issues - POLP Enforcement: Requires authenticated user session
export async function POST(request: NextRequest) {
  try {
    const currentUser = await getAuthenticatedUser(request);
    if (!currentUser) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED: You must be signed in as a registered citizen to report issues.' },
        { status: 401 }
      );
    }

    const issueLimit = rateLimit(`issue-create:${currentUser.id}`, 10, 60 * 60 * 1000);
    if (!issueLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many issue reports. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(issueLimit.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const { title, category, description, locationLat, locationLng, address, imageUrl, reporterName, reporterContact } = body;

    const lat = Number(locationLat);
    const lng = Number(locationLng);

    if (
      typeof title !== 'string' ||
      title.trim().length < 5 ||
      title.trim().length > 200 ||
      !ISSUE_CATEGORIES.includes(category) ||
      typeof description !== 'string' ||
      description.trim().length < 10 ||
      description.trim().length > 5000 ||
      typeof address !== 'string' ||
      address.trim().length < 3 ||
      address.trim().length > 300 ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180
    ) {
      return NextResponse.json(
        { error: 'Invalid issue data. Provide a title, valid category, description, address, and coordinates.' },
        { status: 400 }
      );
    }

    let safeImageUrl: string | undefined;
    if (typeof imageUrl === 'string' && imageUrl.trim()) {
      try {
        const parsed = new URL(imageUrl);
        if (parsed.protocol !== 'https:') throw new Error('not https');
        safeImageUrl = parsed.toString();
      } catch {
        return NextResponse.json({ error: 'Image URL must be a valid HTTPS URL.' }, { status: 400 });
      }
    }

    const newIssue = await db.createIssue(currentUser, {
      title: title.trim(),
      category,
      description: description.trim(),
      locationLat: lat,
      locationLng: lng,
      address: address.trim(),
      imageUrl: safeImageUrl,
      reporterName:
        typeof reporterName === 'string' && reporterName.trim()
          ? reporterName.trim().slice(0, 120)
          : currentUser.name,
      reporterContact:
        typeof reporterContact === 'string' && reporterContact.trim()
          ? reporterContact.trim().slice(0, 254)
          : currentUser.email
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Hygiene issue successfully logged and pinned to Lalitpur Municipality map.',
        data: newIssue
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Error creating issue:', error);
    return NextResponse.json({ error: error.message || 'Failed to create civic issue.' }, { status: 400 });
  }
}
