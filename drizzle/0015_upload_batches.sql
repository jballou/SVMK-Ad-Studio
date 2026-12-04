ALTER TABLE "metrics_daily" ADD COLUMN "perf_batch" text;--> statement-breakpoint
ALTER TABLE "metrics_daily" ADD COLUMN "conv_batch" text;--> statement-breakpoint
ALTER TABLE "metrics_period" ADD COLUMN "perf_batch" text;--> statement-breakpoint
ALTER TABLE "metrics_period" ADD COLUMN "conv_batch" text;