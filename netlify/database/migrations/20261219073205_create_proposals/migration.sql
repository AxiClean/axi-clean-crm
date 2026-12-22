CREATE TABLE "proposal_settings" (
	"owner" text PRIMARY KEY,
	"company" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"terms" text DEFAULT '' NOT NULL,
	"rate" integer NOT NULL,
	"payroll_tax" integer NOT NULL,
	"overhead" integer NOT NULL,
	"margin" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner" text NOT NULL,
	"contact_id" uuid,
	"property_type" text NOT NULL,
	"property_name" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"square_feet" integer,
	"floor_type" text DEFAULT '' NOT NULL,
	"client_name" text DEFAULT '' NOT NULL,
	"client_email" text DEFAULT '' NOT NULL,
	"areas" jsonb NOT NULL,
	"pricing" jsonb NOT NULL,
	"options" jsonb NOT NULL,
	"sender" jsonb NOT NULL,
	"cover_letter" text DEFAULT '' NOT NULL,
	"terms" text DEFAULT '' NOT NULL,
	"valid_until" date,
	"status" text DEFAULT 'Draft' NOT NULL,
	"share_token" text UNIQUE,
	"sent_at" timestamp with time zone,
	"viewed_at" timestamp with time zone,
	"responded_at" timestamp with time zone,
	"accepted_option" jsonb,
	"signer_name" text,
	"signer_title" text,
	"client_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "proposals_owner_idx" ON "proposals" ("owner","updated_at");--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;