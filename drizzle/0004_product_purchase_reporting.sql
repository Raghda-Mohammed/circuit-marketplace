CREATE TYPE "public"."report_reason" AS ENUM('counterfeit', 'fraud', 'misleading', 'image_mismatch', 'not_owned', 'other');--> statement-breakpoint
CREATE TYPE "public"."report_review_state" AS ENUM('new', 'under_review', 'resolved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."shipping_availability" AS ENUM('available', 'not_available');--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "shipping" "shipping_availability" DEFAULT 'not_available' NOT NULL;--> statement-breakpoint

ALTER TABLE "reports" ADD COLUMN "details" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Preserve the original free-text reason before replacing it with the new controlled enum.
-- Existing reports remain reviewable even though their legacy reason cannot be classified reliably.
UPDATE "reports" SET "details" = left("reason"::text, 2000) WHERE "details" = '';--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "reason" SET DATA TYPE "public"."report_reason" USING 'other'::"public"."report_reason";--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "reason" SET DEFAULT 'other';--> statement-breakpoint

ALTER TABLE "reports" ADD COLUMN "admin_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "updated_at" timestamp with time zone;--> statement-breakpoint
UPDATE "reports" SET "updated_at" = "created_at" WHERE "updated_at" IS NULL;--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "updated_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "status" SET DATA TYPE "public"."report_review_state" USING (CASE "status"::text WHEN 'open' THEN 'new'::"public"."report_review_state" WHEN 'resolved' THEN 'resolved'::"public"."report_review_state" ELSE 'rejected'::"public"."report_review_state" END);--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "status" SET DEFAULT 'new';--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reports_product_idx" ON "reports" USING btree ("product_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_one_active_per_user" ON "reports" USING btree ("product_id","user_id") WHERE "reports"."status" IN ('new', 'under_review') AND "reports"."product_id" IS NOT NULL AND "reports"."user_id" IS NOT NULL;--> statement-breakpoint
DROP TYPE "public"."report_state";
