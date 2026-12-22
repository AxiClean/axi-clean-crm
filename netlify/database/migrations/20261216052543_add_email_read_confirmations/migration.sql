ALTER TABLE "tasks" ADD COLUMN "read_receipt_hash" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "read_receipt_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "read_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_read_receipt_hash_key" UNIQUE("read_receipt_hash");