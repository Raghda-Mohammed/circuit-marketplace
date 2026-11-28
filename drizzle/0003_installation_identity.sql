-- Installation identity: one random UUID per marketplace database, generated at install time.
-- Every installation generates its own secrets (APP_SECRET_KEY) and its own identity, and the
-- owner can see the identity in the admin dashboard to record it in the handover note.
ALTER TABLE "settings" ADD COLUMN "installation_id" uuid DEFAULT gen_random_uuid();--> statement-breakpoint
UPDATE "settings" SET "installation_id" = gen_random_uuid() WHERE "installation_id" IS NULL;--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "installation_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "installation_id" SET DEFAULT gen_random_uuid();
