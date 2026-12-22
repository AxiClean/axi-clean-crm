CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"client_id" uuid NOT NULL,
	"name" text NOT NULL,
	"location" text NOT NULL,
	"quantity" integer NOT NULL,
	"reorder_at" integer,
	"target_stock" integer
);
--> statement-breakpoint
ALTER TABLE "bids" ADD COLUMN "estimated_profit" integer;--> statement-breakpoint
CREATE INDEX "inventory_items_owner_idx" ON "inventory_items" ("owner");--> statement-breakpoint
CREATE INDEX "inventory_items_client_idx" ON "inventory_items" ("client_id");--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_client_id_clients_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE;