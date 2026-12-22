CREATE TABLE "dashboard_preferences" (
	"owner" text PRIMARY KEY,
	"widget_order" text[] NOT NULL,
	"hidden_widgets" text[] NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "priority" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "photo" uuid;--> statement-breakpoint
CREATE INDEX "contacts_business_idx" ON "contacts" ("business_id");--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_business_id_contacts_id_fkey" FOREIGN KEY ("business_id") REFERENCES "contacts"("id") ON DELETE SET NULL;