CREATE TABLE "building_research_usage" (
	"scope" text PRIMARY KEY,
	"day" date NOT NULL,
	"searches" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_buildings" ADD COLUMN "research" jsonb;