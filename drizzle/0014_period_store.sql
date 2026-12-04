CREATE TABLE "metrics_period" (
	"ad_id" integer NOT NULL,
	"period" text NOT NULL,
	"period_start" date NOT NULL,
	"spend" real DEFAULT 0 NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"conversions" integer DEFAULT 0 NOT NULL,
	"video_starts" integer,
	"video_completions" integer,
	"extra" jsonb DEFAULT '{}'::jsonb,
	"source" text NOT NULL,
	"perf_as_of" date,
	"conv_as_of" date,
	CONSTRAINT "metrics_period_ad_id_period_period_start_pk" PRIMARY KEY("ad_id","period","period_start")
);
--> statement-breakpoint
ALTER TABLE "import_log" ADD COLUMN "period" text DEFAULT 'daily' NOT NULL;--> statement-breakpoint
ALTER TABLE "metrics_period" ADD CONSTRAINT "metrics_period_ad_id_ads_id_fk" FOREIGN KEY ("ad_id") REFERENCES "public"."ads"("id") ON DELETE no action ON UPDATE no action;