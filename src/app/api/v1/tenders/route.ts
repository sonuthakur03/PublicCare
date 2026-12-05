import { NextRequest, NextResponse } from 'next/server';
import { TenderModel } from '@/lib/models/tender.model';
import { VendorModel } from '@/lib/models/vendor.model';
import { authorize } from '@/lib/api-auth';

const TENDER_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'ACCEPTED',
  'IN_PROGRESS',
  'COMPLETION_SUBMITTED',
  'REJECTED',
  'COMPLETED',
];

export async function GET(request: NextRequest) {
  try {
    const auth = await authorize(request, ['vendor', 'admin', 'municipality_admin', 'superadmin']);
    if (!auth.user) return auth.error;

    const { searchParams } = new URL(request.url);
    const vendorId = searchParams.get('vendorId') || undefined;
    const issueId = searchParams.get('issueId') || undefined;
    const status = searchParams.get('status') || undefined;

    if (status && !TENDER_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid tender status filter.' }, { status: 400 });
    }

    let allowedVendorId = vendorId;

    if (auth.user.role === 'vendor') {
      const vendor = await VendorModel.getByUserId(auth.user.id);
      if (!vendor) {
        return NextResponse.json({ success: true, tenders: [], data: [] }, { status: 200 });
      }
      if (vendorId && vendorId !== vendor.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      allowedVendorId = vendor.id;
    }

    const tenders = await TenderModel.getAll({
      vendorId: allowedVendorId,
      issueId,
      status,
    });

    return NextResponse.json({ success: true, tenders, data: tenders }, { status: 200 });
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
    const { issueId, proposalText, estimatedCostNpr, estimatedDays } = body;

    if (
      !issueId ||
      typeof proposalText !== 'string' ||
      !proposalText.trim() ||
      estimatedCostNpr === undefined ||
      estimatedCostNpr === null ||
      isNaN(Number(estimatedCostNpr)) ||
      Number(estimatedCostNpr) < 0 ||
      estimatedDays === undefined ||
      estimatedDays === null ||
      isNaN(Number(estimatedDays)) ||
      Number(estimatedDays) < 1
    ) {
      return NextResponse.json({ error: 'Required fields missing or invalid' }, { status: 400 });
    }

    const newTender = await TenderModel.create(vendor.id, issueId, {
      proposalText: proposalText.trim(),
      estimatedCostNpr: Number(estimatedCostNpr),
      estimatedDays: Number(estimatedDays)
    });

    return NextResponse.json({ success: true, tender: newTender, data: newTender }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
