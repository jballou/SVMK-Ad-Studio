CREATE TABLE "unmatched_ads" (
	"id" serial PRIMARY KEY NOT NULL,
	"platform" text NOT NULL,
	"external_key" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'performance' NOT NULL,
	"period" text DEFAULT 'daily' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"impressions" bigint DEFAULT 0 NOT NULL,
	"spend" real DEFAULT 0 NOT NULL,
	"as_of" date,
	"batch_id" text,
	"file_name" text,
	"rows" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "unmatched_ads_key" ON "unmatched_ads" USING btree ("platform","external_key","kind","period");