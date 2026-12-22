CREATE TABLE "checklist_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"checklist_id" uuid NOT NULL,
	"due" date NOT NULL,
	"item" integer NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"uploaded_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "building_checklists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"building_id" uuid NOT NULL,
	"title" text NOT NULL,
	"items" text[] NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"repeats" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client_buildings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"client_id" uuid NOT NULL,
	"source_location" text,
	"name" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	CONSTRAINT "client_buildings_source_key" UNIQUE("client_id","source_location")
);
--> statement-breakpoint
CREATE TABLE "workspace_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"workspace_label" text NOT NULL,
	"email" text NOT NULL,
	"user_id" text,
	"permissions" jsonb NOT NULL,
	"building_ids" uuid[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_members_owner_email_key" UNIQUE("owner","email")
);
--> statement-breakpoint
CREATE INDEX "checklist_photos_schedule_day_idx" ON "checklist_photos" ("checklist_id","due");--> statement-breakpoint
CREATE INDEX "checklist_photos_owner_idx" ON "checklist_photos" ("owner");--> statement-breakpoint
CREATE INDEX "building_checklists_owner_idx" ON "building_checklists" ("owner");--> statement-breakpoint
CREATE INDEX "building_checklists_building_idx" ON "building_checklists" ("building_id");--> statement-breakpoint
CREATE INDEX "client_buildings_owner_idx" ON "client_buildings" ("owner");--> statement-breakpoint
CREATE INDEX "workspace_members_user_idx" ON "workspace_members" ("user_id");--> statement-breakpoint
CREATE INDEX "workspace_members_email_idx" ON "workspace_members" ("email");--> statement-breakpoint
ALTER TABLE "checklist_photos" ADD CONSTRAINT "checklist_photos_checklist_id_building_checklists_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "building_checklists"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "building_checklists" ADD CONSTRAINT "building_checklists_building_id_client_buildings_id_fkey" FOREIGN KEY ("building_id") REFERENCES "client_buildings"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "client_buildings" ADD CONSTRAINT "client_buildings_client_id_clients_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE;