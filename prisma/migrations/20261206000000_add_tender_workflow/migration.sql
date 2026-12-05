ALTER TABLE "tenders"
    ADD COLUMN IF NOT EXISTS "work_started_at" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "progress_notes" TEXT,
    ADD COLUMN IF NOT EXISTS "progress_updated_at" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3);
