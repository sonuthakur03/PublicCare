import { NextRequest, NextResponse } from 'next/server';
import { TenderModel } from '@/lib/models/tender.model';
import { VendorModel } from '@/lib/models/vendor.model';
import { authorize } from '@/lib/api-auth';

export async function GET(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const auth = await authorize(request, ['vendor', 'admin', 'municipality_admin', 'superadmin']);
    if (!auth.user) return auth.error;

    const tender = await TenderModel.getById(id);
    if (!tender) return NextResponse.json({ error: 'Tender not found' }, { status: 404 });

    if (auth.user.role === 'vendor') {
      const vendor = await VendorModel.getById(tender.vendorId);
      if (!vendor || vendor.userId !== auth.user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    return NextResponse.json({ success: true, tender, data: tender }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, segmentData: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await segmentData.params;
    const auth = await authorize(request, ['vendor', 'admin', 'municipality_admin', 'superadmin']);
    if (!auth.user) return auth.error;

    const tender = await TenderModel.getById(id);
    if (!tender) return NextResponse.json({ error: 'Tender not found' }, { status: 404 });

    const body = await request.json();
    const isOfficer = ['admin', 'municipality_admin', 'superadmin'].includes(auth.user.role);
    if (!isOfficer) {
      const vendor = await VendorModel.getById(tender.vendorId);
      if (!vendor || vendor.userId !== auth.user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    let responseNotes: string | undefined;
    if (body.responseNotes !== undefined && body.responseNotes !== null) {
      if (typeof body.responseNotes !== 'string') {
        return NextResponse.json({ error: 'Invalid response notes.' }, { status: 400 });
      }
      responseNotes = body.responseNotes.trim().slice(0, 2000) || undefined;
    }

    let updatedTender;
    if (auth.user.role === 'vendor') {
      if (!['IN_PROGRESS', 'COMPLETION_SUBMITTED'].includes(body.status)) {
        return NextResponse.json({ error: 'Invalid vendor progress action.' }, { status: 400 });
      }
      if (typeof body.progressNotes !== 'string' || !body.progressNotes.trim()) {
        return NextResponse.json({ error: 'Progress notes are required.' }, { status: 400 });
      }
      const progressNotes = body.progressNotes.trim().slice(0, 2000);
      updatedTender = await TenderModel.updateProgress(
        id,
        progressNotes,
        body.status === 'COMPLETION_SUBMITTED'
      );
    } else {
      switch (body.status) {
        case 'ACCEPTED':
        case 'REJECTED':
          updatedTender = await TenderModel.respond(id, body.status, responseNotes);
          break;
        case 'IN_PROGRESS':
          updatedTender = await TenderModel.startWork(id);
          break;
        case 'COMPLETED':
          updatedTender = await TenderModel.verifyCompletion(id, responseNotes);
          break;
        default:
          return NextResponse.json({ error: 'Invalid tender action.' }, { status: 400 });
      }
    }

    return NextResponse.json({ success: true, tender: updatedTender, data: updatedTender }, { status: 200 });
  } catch (error: any) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    const status = message === 'TENDER_NOT_FOUND'
      ? 404
      : message === 'ISSUE_ALREADY_ASSIGNED' || message === 'ISSUE_ALREADY_RESOLVED' || message === 'INVALID_TENDER_TRANSITION'
        ? 409
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
