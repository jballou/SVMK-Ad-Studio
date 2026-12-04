CREATE TABLE "lp_site_daily" (
	"path" text NOT NULL,
	"day" date NOT NULL,
	"metric" text NOT NULL,
	"value" integer NOT NULL,
	CONSTRAINT "lp_site_daily_path_day_metric_pk" PRIMARY KEY("path","day","metric")
);
