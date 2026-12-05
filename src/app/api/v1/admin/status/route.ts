import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorize } from '@/lib/api-auth';
import { IssueStatus } from '@/types';

const VALID_STATUSES: IssueStatus[] = ['REPORTED', 'CRITICAL', 'IN_PROGRESS', 'RESOLVED'];

// POST /api/v1/admin/status - POLP Enforcement: Requires municipality_admin role
export async function POST(request: NextRequest) {
  try {
    const auth = await authorize(request, ['admin', 'municipality_admin']);
    if (!auth.user) return auth.error;

    const body = await request.json();
    const { issueId, status, notes } = body;

    if (!issueId || !status) {
      return NextResponse.json({ error: 'issueId and status are required' }, { status: 400 });
    }

    if (!VALID_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid issue status.' }, { status: 400 });
    }

    const updatedIssue = await db.updateIssueStatus(auth.user, issueId, status as IssueStatus, notes);

    return NextResponse.json({
      success: true,
      message: `Issue ${issueId} status successfully updated to ${status}.`,
      data: updatedIssue
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update issue status.' }, { status: 400 });
  }
}
