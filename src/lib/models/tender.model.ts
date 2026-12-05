import { Tender, TenderStatus } from '@/types';
import { prisma } from '../prisma';

export const TenderModel = {
  toType(record: any): Tender {
    return {
      id: record.id,
      vendorId: record.vendorId,
      issueId: record.issueId,
      proposalText: record.proposalText,
      estimatedCostNpr: record.estimatedCostNpr,
      estimatedDays: record.estimatedDays,
      status: record.status as TenderStatus,
      submittedAt: typeof record.submittedAt === 'string' ? record.submittedAt : record.submittedAt.toISOString(),
      respondedAt: record.respondedAt ? (typeof record.respondedAt === 'string' ? record.respondedAt : record.respondedAt.toISOString()) : undefined,
      responseNotes: record.responseNotes || undefined,
      workStartedAt: record.workStartedAt ? (typeof record.workStartedAt === 'string' ? record.workStartedAt : record.workStartedAt.toISOString()) : undefined,
      progressNotes: record.progressNotes || undefined,
      progressUpdatedAt: record.progressUpdatedAt ? (typeof record.progressUpdatedAt === 'string' ? record.progressUpdatedAt : record.progressUpdatedAt.toISOString()) : undefined,
      completedAt: record.completedAt ? (typeof record.completedAt === 'string' ? record.completedAt : record.completedAt.toISOString()) : undefined,
      vendor: record.vendor ? {
        id: record.vendor.id,
        companyName: record.vendor.companyName,
        businessType: record.vendor.businessType,
        contactPhone: record.vendor.contactPhone || undefined,
        logoUrl: record.vendor.logoUrl || undefined,
      } : undefined,
      issue: record.issue ? {
        id: record.issue.id,
        title: record.issue.title,
        category: record.issue.category,
        status: record.issue.status,
        address: record.issue.address,
      } : undefined,
    };
  },

  async getAll(filters?: { vendorId?: string; issueId?: string; status?: string }): Promise<Tender[]> {
    const where: any = {};
    if (filters?.vendorId) where.vendorId = filters.vendorId;
    if (filters?.issueId) where.issueId = filters.issueId;
    if (filters?.status) where.status = filters.status;

    const list = await prisma.tender.findMany({
      where,
      include: {
        vendor: { select: { id: true, companyName: true, businessType: true, contactPhone: true, logoUrl: true } },
        issue: { select: { id: true, title: true, category: true, status: true, address: true } }
      },
      orderBy: { submittedAt: 'desc' }
    });
    return list.map((t: any) => this.toType(t));
  },

  async getById(id: string): Promise<Tender | null> {
    const found = await prisma.tender.findUnique({
      where: { id },
      include: {
        vendor: { select: { id: true, companyName: true, businessType: true, contactPhone: true, logoUrl: true } },
        issue: { select: { id: true, title: true, category: true, status: true, address: true } }
      }
    });
    if (!found) return null;
    return this.toType(found);
  },

  async getByVendorId(vendorId: string): Promise<Tender[]> {
    return this.getAll({ vendorId });
  },

  async getByIssueId(issueId: string): Promise<Tender[]> {
    return this.getAll({ issueId });
  },

  async create(vendorId: string, issueId: string, data: { proposalText: string; estimatedCostNpr: number; estimatedDays: number }): Promise<Tender> {
    const created = await prisma.tender.create({
      data: {
        vendor: { connect: { id: vendorId } },
        issue: { connect: { id: issueId } },
        proposalText: data.proposalText,
        estimatedCostNpr: data.estimatedCostNpr,
        estimatedDays: data.estimatedDays,
        status: 'SUBMITTED',
      }
    });
    return this.toType(created);
  },

  async respond(id: string, status: 'ACCEPTED' | 'REJECTED', responseNotes?: string): Promise<Tender> {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.tender.findUnique({ where: { id } });
      if (!existing) throw new Error('TENDER_NOT_FOUND');

      await tx.$queryRaw`SELECT "id" FROM "issues" WHERE "id" = ${existing.issueId} FOR UPDATE`;
      const current = await tx.tender.findUnique({ where: { id } });
      if (!current || current.status !== 'SUBMITTED') throw new Error('INVALID_TENDER_TRANSITION');

      if (status === 'ACCEPTED') {
        const assignedTender = await tx.tender.findFirst({
          where: {
            issueId: current.issueId,
            id: { not: id },
            status: { in: ['ACCEPTED', 'IN_PROGRESS', 'COMPLETION_SUBMITTED', 'COMPLETED'] },
          },
        });
        if (assignedTender) throw new Error('ISSUE_ALREADY_ASSIGNED');
      }

      return tx.tender.update({
        where: { id },
        data: { status, responseNotes, respondedAt: new Date() },
      });
    });
    return this.toType(updated);
  },

  async startWork(id: string): Promise<Tender> {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.tender.findUnique({ where: { id } });
      if (!existing) throw new Error('TENDER_NOT_FOUND');

      await tx.$queryRaw`SELECT "id" FROM "issues" WHERE "id" = ${existing.issueId} FOR UPDATE`;
      const current = await tx.tender.findUnique({ where: { id } });
      if (!current || current.status !== 'ACCEPTED') throw new Error('INVALID_TENDER_TRANSITION');

      const anotherAssignment = await tx.tender.findFirst({
        where: {
          issueId: current.issueId,
          id: { not: id },
          status: { in: ['IN_PROGRESS', 'COMPLETION_SUBMITTED', 'COMPLETED'] },
        },
      });
      if (anotherAssignment) throw new Error('ISSUE_ALREADY_ASSIGNED');

      const issue = await tx.issue.findUnique({ where: { id: current.issueId } });
      if (!issue || issue.status === 'RESOLVED') throw new Error('ISSUE_ALREADY_RESOLVED');

      const workStartedAt = new Date();
      await tx.issue.update({
        where: { id: current.issueId },
        data: { status: 'IN_PROGRESS' },
      });
      return tx.tender.update({
        where: { id },
        data: { status: 'IN_PROGRESS', workStartedAt },
      });
    });
    return this.toType(updated);
  },

  async updateProgress(id: string, progressNotes: string, submitCompletion: boolean): Promise<Tender> {
    const updated = await prisma.tender.updateMany({
      where: { id, status: 'IN_PROGRESS' },
      data: {
        status: submitCompletion ? 'COMPLETION_SUBMITTED' : 'IN_PROGRESS',
        progressNotes,
        progressUpdatedAt: new Date(),
      },
    });
    if (updated.count !== 1) {
      const current = await prisma.tender.findUnique({ where: { id }, select: { id: true } });
      if (!current) throw new Error('TENDER_NOT_FOUND');
      throw new Error('INVALID_TENDER_TRANSITION');
    }

    const tender = await prisma.tender.findUnique({ where: { id } });
    if (!tender) throw new Error('TENDER_NOT_FOUND');
    return this.toType(tender);
  },

  async verifyCompletion(id: string, responseNotes?: string): Promise<Tender> {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.tender.findUnique({ where: { id } });
      if (!existing) throw new Error('TENDER_NOT_FOUND');

      await tx.$queryRaw`SELECT "id" FROM "issues" WHERE "id" = ${existing.issueId} FOR UPDATE`;
      const current = await tx.tender.findUnique({ where: { id } });
      if (!current || current.status !== 'COMPLETION_SUBMITTED') {
        throw new Error('INVALID_TENDER_TRANSITION');
      }

      const completedAt = new Date();
      await tx.issue.update({
        where: { id: current.issueId },
        data: {
          status: 'RESOLVED',
          resolvedAt: completedAt,
          resolutionNotes: responseNotes || current.progressNotes || 'Completion verified by a municipal officer.',
        },
      });
      return tx.tender.update({
        where: { id },
        data: { status: 'COMPLETED', completedAt, responseNotes },
      });
    });
    return this.toType(updated);
  }
};
