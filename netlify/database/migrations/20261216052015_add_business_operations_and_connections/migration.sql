CREATE TABLE "business_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"source_id" text,
	"date" date NOT NULL,
	"description" text NOT NULL,
	"amount" integer NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "business_entries_owner_source_key" UNIQUE("owner","source_id")
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"owner" text NOT NULL,
	"provider" text NOT NULL,
	"label" text NOT NULL,
	"credential" text NOT NULL,
	"cursor" text,
	"synced_at" timestamp with time zone,
	CONSTRAINT "connections_owner_provider_key" UNIQUE("owner","provider")
);
--> statement-breakpoint
CREATE TABLE "location_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"client_id" uuid NOT NULL,
	"location" text NOT NULL,
	"month" date NOT NULL,
	"category" text NOT NULL,
	"amount" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"client_id" uuid NOT NULL,
	"location" text NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"quantity" integer NOT NULL,
	"threshold" integer
);
--> statement-breakpoint
CREATE INDEX "business_entries_owner_date_idx" ON "business_entries" ("owner","date");--> statement-breakpoint
CREATE INDEX "location_expenses_owner_idx" ON "location_expenses" ("owner");--> statement-breakpoint
CREATE INDEX "supplies_owner_idx" ON "supplies" ("owner");--> statement-breakpoint
ALTER TABLE "location_expenses" ADD CONSTRAINT "location_expenses_client_id_clients_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_client_id_clients_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE;