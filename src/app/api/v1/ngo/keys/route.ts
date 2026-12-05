import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorize } from '@/lib/api-auth';

// GET /api/v1/ngo/keys - List NGO API keys scoped to authenticated NGO user
export async function GET(request: NextRequest) {
  try {
    const auth = await authorize(request, ['ngo', 'municipality_admin']);
    if (!auth.user) return auth.error;

    const currentUser = auth.user;

    const keys = await db.getNgoApiKeys(currentUser);
    return NextResponse.json({ success: true, count: keys.length, data: keys });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to retrieve NGO keys' }, { status: 500 });
  }
}

// POST /api/v1/ngo/keys - Generate a new NGO API key linked to user
export async function POST(request: NextRequest) {
  try {
    const auth = await authorize(request, ['ngo', 'municipality_admin']);
    if (!auth.user) return auth.error;

    const currentUser = auth.user;
    const body = await request.json();
    const { orgName, tier = 'COMMUNITY' } = body;

    if (tier !== 'COMMUNITY' && tier !== 'ENTERPRISE') {
      return NextResponse.json({ error: 'Invalid API key tier.' }, { status: 400 });
    }

    const rawOrgName = orgName || currentUser.organizationName || currentUser.name;
    const finalOrgName = typeof rawOrgName === 'string' ? rawOrgName.trim() : '';

    if (finalOrgName.length < 2 || finalOrgName.length > 160) {
      return NextResponse.json({ error: 'Invalid organization name.' }, { status: 400 });
    }

    const keyObj = await db.generateNgoApiKey(currentUser, finalOrgName, tier);
    return NextResponse.json({
      success: true,
      message: 'NGO API Key generated and linked to your organization account.',
      data: keyObj
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to generate NGO key' }, { status: 400 });
  }
}
