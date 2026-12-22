ALTER TABLE "location_expenses" ADD COLUMN "inventory_item_id" uuid;--> statement-breakpoint
ALTER TABLE "location_expenses" ADD COLUMN "order_item_name" text;--> statement-breakpoint
ALTER TABLE "location_expenses" ADD COLUMN "ordered_on" date;--> statement-breakpoint
ALTER TABLE "location_expenses" ADD COLUMN "ordered_quantity" integer;--> statement-breakpoint
ALTER TABLE "location_expenses" ADD COLUMN "received_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "location_expenses_pending_order_idx" ON "location_expenses" ("inventory_item_id") WHERE "inventory_item_id" is not null and "received_at" is null;--> statement-breakpoint
ALTER TABLE "location_expenses" ADD CONSTRAINT "location_expenses_inventory_item_id_inventory_items_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE SET NULL;