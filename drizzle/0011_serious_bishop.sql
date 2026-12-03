CREATE TABLE "campaign_index" (
	"id" serial PRIMARY KEY NOT NULL,
	"campaign" text NOT NULL,
	"ss_scs" text,
	"geo" text,
	"month" text,
	"year" text,
	"funnel" text,
	"ab_test" text,
	"icp" text,
	"platforms" text,
	"format" text,
	"placement" text,
	"ad_names" jsonb NOT NULL
);
