CREATE TABLE "import_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"platform" text NOT NULL,
	"kind" text NOT NULL,
	"file_name" text,
	"report_date" date,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"days" integer DEFAULT 0 NOT NULL,
	"updated_days" integer DEFAULT 0 NOT NULL,
	"newer_kept_days" integer DEFAULT 0 NOT NULL,
	"ads_matched" integer DEFAULT 0 NOT NULL,
	"ads_created" integer DEFAULT 0 NOT NULL,
	"ads_skipped" integer DEFAULT 0 NOT NULL,
	"spend" real DEFAULT 0 NOT NULL,
	"impressions" bigint DEFAULT 0 NOT NULL,
	"conversions" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "import_log_batch_id_unique" UNIQUE("batch_id")
);
--> statement-breakpoint
ALTER TABLE "metrics_daily" ADD COLUMN "perf_as_of" date;--> statement-breakpoint
ALTER TABLE "metrics_daily" ADD COLUMN "conv_as_of" date;