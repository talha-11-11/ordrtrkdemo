CREATE TABLE "area_days" (
	"society" text PRIMARY KEY NOT NULL,
	"days" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "business_name" SET DEFAULT 'Aqua Nature';