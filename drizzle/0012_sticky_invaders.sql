CREATE TABLE "ad_copy" (
	"id" serial PRIMARY KEY NOT NULL,
	"ad_name" text NOT NULL,
	"platform" text NOT NULL,
	"copy_type" text NOT NULL,
	"carousel" integer,
	"text" text NOT NULL,
	"char_limit" integer,
	"cta" text,
	"geo" text,
	"url" text,
	"campaign" text
);
