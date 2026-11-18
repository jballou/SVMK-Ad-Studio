CREATE TABLE "campaign_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"year" text NOT NULL,
	"launch" text,
	"campaign" text NOT NULL,
	"channel" text,
	"platform" text,
	"funnel" text,
	"format" text,
	"ss_scs" text,
	"icp" text,
	"geo" text,
	"vendor" text,
	"notes" text,
	"variants" integer,
	"total_ads" integer,
	"status" text
);
--> statement-breakpoint
CREATE TABLE "landing_pages" (
	"id" serial PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"geo" text,
	"funnel" text,
	"tier" text,
	"intent" text,
	"goal" text,
	"platform" text,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "landing_pages_url_unique" UNIQUE("url")
);
--> statement-breakpoint
ALTER TABLE "ads" ADD COLUMN "file_url" text;--> statement-breakpoint
ALTER TABLE "ads" ADD COLUMN "srt_url" text;--> statement-breakpoint
ALTER TABLE "ads" ADD COLUMN "drive_file_id" text;--> statement-breakpoint
ALTER TABLE "ads" ADD COLUMN "campaign" text;--> statement-breakpoint
ALTER TABLE "ads" ADD COLUMN "content_tag" text;--> statement-breakpoint
ALTER TABLE "ads" ADD COLUMN "slides" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_plans_row" ON "campaign_plans" USING btree ("year","campaign",coalesce("platform", ''),coalesce("funnel", ''),coalesce("geo", ''),coalesce("format", ''));