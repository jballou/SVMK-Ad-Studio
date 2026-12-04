CREATE TYPE "public"."user_role" AS ENUM('admin', 'contributor', 'viewer');--> statement-breakpoint
CREATE TABLE "activity_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp DEFAULT now() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"event" text NOT NULL,
	"detail" text
);
--> statement-breakpoint
CREATE TABLE "users" (
	"email" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"role" "user_role" DEFAULT 'viewer' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"last_seen_at" timestamp
);
--> statement-breakpoint
INSERT INTO "users" ("email", "name", "role") VALUES
  ('agerrity@surveymonkey.com', 'agerrity', 'admin'),
  ('jballou@surveymonkey.com', 'jballou', 'admin'),
  ('tpadilla@surveymonkey.com', 'tpadilla', 'admin'),
  ('ttran@surveymonkey.com', 'ttran', 'admin'),
  ('bricem@surveymonkey.com', 'bricem', 'admin'),
  ('lvazir@surveymonkey.com', 'lvazir', 'admin'),
  ('aviquez@surveymonkey.com', 'aviquez', 'admin')
ON CONFLICT ("email") DO NOTHING;
