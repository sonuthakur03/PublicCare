'use client';

import { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { PublicAssignedTender } from '@/types';

export default function AssignedVendorProgress({ assignment }: { assignment: PublicAssignedTender }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    updateTime();
    const interval = window.setInterval(updateTime, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  let statusMessage = 'Selected by the officer; work has not been dispatched yet.';
  if (assignment.status === 'IN_PROGRESS') statusMessage = 'Work is in progress.';
  if (assignment.status === 'COMPLETION_SUBMITTED') statusMessage = 'Vendor reports the work is complete; awaiting officer verification.';
  if (assignment.status === 'COMPLETED') statusMessage = 'Work completion verified by the officer.';

  const deadline = assignment.workStartedAt
    ? new Date(assignment.workStartedAt).getTime() + assignment.estimatedDays * 24 * 60 * 60 * 1000
    : null;
  const remainingMs = now !== null && deadline !== null ? deadline - now : null;
  const remainingDays = remainingMs === null ? 0 : Math.floor(Math.abs(remainingMs) / (24 * 60 * 60 * 1000));
  const remainingHours = remainingMs === null ? 0 : Math.floor((Math.abs(remainingMs) % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));

  return (
    <section className="mt-4 rounded-lg border border-[#B8D8CD] bg-[#F0F7F3] p-4" aria-label="Assigned vendor progress">
      <div className="flex items-start gap-3">
        <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0F6E64]" />
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold text-[#211D17]">Assigned vendor: {assignment.vendorName}</h4>
          <p className="mt-1 text-sm text-[#59524A]">{statusMessage}</p>

          {['IN_PROGRESS', 'COMPLETION_SUBMITTED'].includes(assignment.status) && deadline !== null && (
            <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-[#7A5108]" aria-live="polite">
              <Clock className="h-4 w-4" />
              {remainingMs === null
                ? `Estimated timeline: ${assignment.estimatedDays} days`
                : remainingMs >= 0
                  ? `${remainingDays} days ${remainingHours} hours remaining`
                  : `Overdue by ${remainingDays} days ${remainingHours} hours`}
            </p>
          )}

          {assignment.status === 'COMPLETED' && (
            <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-[#157F4A]">
              <ShieldCheck className="h-4 w-4" /> Verified complete
            </p>
          )}

          {assignment.progressNotes && (
            <div className="mt-3 rounded-md border border-[#D6CFC0] bg-white p-3">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#0F6E64]">
                <CheckCircle2 className="h-4 w-4" /> Vendor progress
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#59524A]">{assignment.progressNotes}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
