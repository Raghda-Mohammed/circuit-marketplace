ALTER TYPE "public"."payment_state" ADD VALUE 'refunded';--> statement-breakpoint
ALTER TYPE "public"."promo_state" ADD VALUE 'cancelled';--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "banner_slots" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_banner_slots_range" CHECK ("settings"."banner_slots" BETWEEN 1 AND 12);--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."settings_protect_installation"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.installed_at IS NOT NULL THEN
      RAISE EXCEPTION 'The installation record cannot be deleted once the marketplace is installed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.installed_at IS NOT NULL AND (NEW.installed_at IS NULL OR NEW.installed_at <> OLD.installed_at) THEN
    RAISE EXCEPTION 'installed_at cannot be cleared or changed once the marketplace is installed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$fn$;--> statement-breakpoint
DROP TRIGGER IF EXISTS "settings_protect_installation" ON "settings";--> statement-breakpoint
CREATE TRIGGER "settings_protect_installation" BEFORE UPDATE OR DELETE ON "settings" FOR EACH ROW EXECUTE FUNCTION "public"."settings_protect_installation"();
