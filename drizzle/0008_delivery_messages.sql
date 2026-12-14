ALTER TABLE "deliveries" ADD COLUMN "msg" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
UPDATE "deliveries" SET "msg" = 'sent';
