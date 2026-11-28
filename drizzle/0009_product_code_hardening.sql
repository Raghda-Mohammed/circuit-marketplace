-- Give every existing listing a longer deterministic public code and prevent
-- future inserts from silently receiving the same empty-string default.
UPDATE "products"
SET "code" = 'P-' || upper(substr(replace("id"::text, '-', ''), 1, 16))
WHERE "code" = '' OR length("code") < 18;
--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "code" DROP DEFAULT;
--> statement-breakpoint
