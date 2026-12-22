CREATE TABLE "subscriptions" (
	"owner" text PRIMARY KEY,
	"status" text DEFAULT 'trial' NOT NULL,
	"trial_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"trial_ends_at" timestamp with time zone NOT NULL,
	"subscribed_at" timestamp with time zone,
	"plan" text DEFAULT 'monthly' NOT NULL,
	"price" integer DEFAULT 3900 NOT NULL,
	"card_last4" text,
	"card_brand" text
);
--> statement-breakpoint
CREATE INDEX "subscriptions_owner_idx" ON "subscriptions" ("owner");