CREATE TABLE "content_tags" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"topic" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"keywords" text DEFAULT '' NOT NULL,
	"lp" text DEFAULT '' NOT NULL,
	"type" text DEFAULT '' NOT NULL,
	"tier" text DEFAULT '' NOT NULL,
	"pillar" text DEFAULT '' NOT NULL,
	"icp" text DEFAULT '' NOT NULL,
	"ss_scs" text DEFAULT '' NOT NULL,
	"funnel" text DEFAULT '' NOT NULL,
	"geo" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
