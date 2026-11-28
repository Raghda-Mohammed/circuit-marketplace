CREATE TABLE "brands" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  CONSTRAINT "brands_slug_unique" UNIQUE("slug")
);

CREATE INDEX "brands_enabled_idx"
ON "brands" ("enabled", "name");

ALTER TABLE "products"
ADD COLUMN "brand_id" uuid;

ALTER TABLE "products"
ADD CONSTRAINT "products_brand_id_brands_id_fk"
FOREIGN KEY ("brand_id")
REFERENCES "brands"("id")
ON DELETE SET NULL;

CREATE INDEX "products_brand_idx"
ON "products" ("brand_id");