ALTER TABLE "deliveries" ADD COLUMN "created_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "created_by" text DEFAULT '' NOT NULL;