CREATE TABLE "client_months" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"client_id" uuid NOT NULL,
	"month" date NOT NULL,
	"locations" jsonb NOT NULL,
	CONSTRAINT "client_months_client_month_key" UNIQUE("client_id","month")
);
--> statement-breakpoint
CREATE INDEX "client_months_owner_idx" ON "client_months" ("owner");--> statement-breakpoint
ALTER TABLE "client_months" ADD CONSTRAINT "client_months_client_id_clients_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE;