CREATE TABLE "checklist_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"checklist_id" uuid NOT NULL,
	"due" date NOT NULL,
	"item" integer NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL,
	CONSTRAINT "checklist_notes_occurrence_item_key" UNIQUE("checklist_id","due","item")
);
--> statement-breakpoint
CREATE INDEX "checklist_notes_owner_due_idx" ON "checklist_notes" ("owner","due");--> statement-breakpoint
ALTER TABLE "checklist_notes" ADD CONSTRAINT "checklist_notes_checklist_id_building_checklists_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "building_checklists"("id") ON DELETE RESTRICT;