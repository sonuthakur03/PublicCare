-- Add the chat, vendor, ad, and tender tables that were previously created
-- outside the Prisma migration history. The statements are idempotent so this
-- migration can also be applied safely to databases that already have them.

CREATE TABLE IF NOT EXISTS "chat_messages" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "sender_name" TEXT NOT NULL,
    "is_anonymous" BOOLEAN NOT NULL DEFAULT true,
    "text" TEXT NOT NULL,
    "room_key" TEXT NOT NULL,
    "ip_subnet" TEXT NOT NULL,
    "location_lat" DOUBLE PRECISION,
    "location_lng" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "vendors" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "company_name" TEXT NOT NULL,
    "business_type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "contact_phone" TEXT,
    "website" TEXT,
    "logo_url" TEXT,
    "location_lat" DOUBLE PRECISION NOT NULL,
    "location_lng" DOUBLE PRECISION NOT NULL,
    "address" TEXT NOT NULL,
    "service_radius" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "is_approved" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ads" (
    "id" TEXT NOT NULL,
    "vendor_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "image_url" TEXT,
    "link_url" TEXT,
    "placement" TEXT NOT NULL DEFAULT 'FEED',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_approved" BOOLEAN NOT NULL DEFAULT false,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "start_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ads_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tenders" (
    "id" TEXT NOT NULL,
    "vendor_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "proposal_text" TEXT NOT NULL,
    "estimated_cost_npr" DOUBLE PRECISION NOT NULL,
    "estimated_days" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),
    "response_notes" TEXT,

    CONSTRAINT "tenders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "vendors_user_id_key" ON "vendors"("user_id");
CREATE INDEX IF NOT EXISTS "idx_chat_created" ON "chat_messages"("created_at");
CREATE INDEX IF NOT EXISTS "idx_chat_room" ON "chat_messages"("room_key");
CREATE INDEX IF NOT EXISTS "idx_vendors_approved" ON "vendors"("is_approved");
CREATE INDEX IF NOT EXISTS "idx_vendors_business_type" ON "vendors"("business_type");
CREATE INDEX IF NOT EXISTS "idx_ads_active" ON "ads"("is_active");
CREATE INDEX IF NOT EXISTS "idx_ads_approved" ON "ads"("is_approved");
CREATE INDEX IF NOT EXISTS "idx_ads_placement" ON "ads"("placement");
CREATE INDEX IF NOT EXISTS "idx_tenders_issue" ON "tenders"("issue_id");
CREATE INDEX IF NOT EXISTS "idx_tenders_status" ON "tenders"("status");
CREATE INDEX IF NOT EXISTS "idx_tenders_vendor" ON "tenders"("vendor_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_user_id_fkey') THEN
        ALTER TABLE "chat_messages"
            ADD CONSTRAINT "chat_messages_user_id_fkey"
            FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vendors_user_id_fkey') THEN
        ALTER TABLE "vendors"
            ADD CONSTRAINT "vendors_user_id_fkey"
            FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ads_vendor_id_fkey') THEN
        ALTER TABLE "ads"
            ADD CONSTRAINT "ads_vendor_id_fkey"
            FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenders_vendor_id_fkey') THEN
        ALTER TABLE "tenders"
            ADD CONSTRAINT "tenders_vendor_id_fkey"
            FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenders_issue_id_fkey') THEN
        ALTER TABLE "tenders"
            ADD CONSTRAINT "tenders_issue_id_fkey"
            FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
