CREATE TABLE "email_campaigns" (
	"owner" text NOT NULL,
	"provider" text NOT NULL,
	"remote_id" text NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"due_at" timestamp with time zone,
	CONSTRAINT "email_campaigns_owner_provider_remote_key" UNIQUE("owner","provider","remote_id")
);
--> statement-breakpoint
CREATE TABLE "sms_campaigns" (
	"id" uuid PRIMARY KEY,
	"owner" text NOT NULL,
	"operator_email" text NOT NULL,
	"name" text NOT NULL,
	"body" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"canceled" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sms_consents" (
	"owner" text NOT NULL,
	"contact_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"evidence" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sms_consents_owner_contact_key" UNIQUE("owner","contact_id")
);
--> statement-breakpoint
CREATE TABLE "sms_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"campaign_id" uuid NOT NULL,
	"contact_id" uuid,
	"phone" text NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"claimed_at" timestamp with time zone,
	CONSTRAINT "sms_deliveries_campaign_phone_key" UNIQUE("campaign_id","phone")
);
--> statement-breakpoint
CREATE TABLE "sms_opt_outs" (
	"phone" text PRIMARY KEY,
	"blocked" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "business_entries" ADD COLUMN "bank_provider" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "sync_email" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "sync_attempted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "sms_campaigns_owner_idx" ON "sms_campaigns" ("owner");--> statement-breakpoint
CREATE INDEX "sms_campaigns_due_idx" ON "sms_campaigns" ("due_at");--> statement-breakpoint
CREATE INDEX "sms_deliveries_state_idx" ON "sms_deliveries" ("state");--> statement-breakpoint
ALTER TABLE "sms_consents" ADD CONSTRAINT "sms_consents_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sms_deliveries" ADD CONSTRAINT "sms_deliveries_campaign_id_sms_campaigns_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "sms_campaigns"("id") ON DELETE CASCADE;