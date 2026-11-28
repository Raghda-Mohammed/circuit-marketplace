CREATE TABLE "hero_slides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_id" uuid,
	"asset" text,
	"title" text DEFAULT '' NOT NULL,
	"title_ar" text DEFAULT '' NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"subtitle_ar" text DEFAULT '' NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hero_slides_one_source" CHECK (("hero_slides"."media_id" is null) <> ("hero_slides"."asset" is null))
);
--> statement-breakpoint
CREATE TABLE "purchase_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_requests_status_valid" 
	CHECK ("purchase_requests"."status" in ('new', 'contacted', 'closed'))
);
--> statement-breakpoint
ALTER TABLE "plans" DROP CONSTRAINT "plans_values_valid";--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "image_limit" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
UPDATE "plans" SET "image_limit" = 3 WHERE "key" != 'free';--> statement-breakpoint

ALTER TABLE "products" ADD COLUMN "code" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "old_price" integer;--> statement-breakpoint


ALTER TABLE "settings" ADD COLUMN "whatsapp" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "whatsapp" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "terms_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD CONSTRAINT "hero_slides_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "hero_slides_order_idx" ON "hero_slides" USING btree ("enabled","position");--> statement-breakpoint
CREATE INDEX "purchase_requests_buyer_idx" ON "purchase_requests" USING btree ("buyer_id","created_at");--> statement-breakpoint
CREATE INDEX "purchase_requests_seller_idx" ON "purchase_requests" USING btree ("seller_id","created_at");--> statement-breakpoint

UPDATE "products" SET "code" = 'P-' || upper(substr(replace("id"::text, '-', ''), 1, 8)) WHERE "code" = '';--> statement-breakpoint
CREATE UNIQUE INDEX "products_code_unique" ON "products" USING btree ("code");--> statement-breakpoint

ALTER TABLE "plans" ADD CONSTRAINT "plans_values_valid" CHECK ("plans"."price" >= 0 AND "plans"."duration_days" > 0 AND "plans"."product_limit" >= 0 AND "plans"."image_limit" >= 1 AND ("plans"."key" != 'free' OR ("plans"."price" = 0 AND "plans"."enabled")));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_discount_valid" CHECK ("products"."old_price" is null OR "products"."old_price" > "products"."price");