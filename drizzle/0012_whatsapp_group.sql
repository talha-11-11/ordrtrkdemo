CREATE TABLE "wa_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"wa_id" text,
	"source" text DEFAULT 'group' NOT NULL,
	"chat" text DEFAULT '' NOT NULL,
	"from_phone" text DEFAULT '' NOT NULL,
	"from_name" text DEFAULT '' NOT NULL,
	"text" text NOT NULL,
	"status" text DEFAULT 'ignored' NOT NULL,
	"std" integer DEFAULT 0 NOT NULL,
	"disp" integer DEFAULT 0 NOT NULL,
	"b15" integer DEFAULT 0 NOT NULL,
	"b05" integer DEFAULT 0 NOT NULL,
	"customer_id" integer,
	"call_id" integer,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_status" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_qr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_group" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_groups" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_phone" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_seen_at" timestamp;--> statement-breakpoint
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "wa_messages_wa_id_uq" ON "wa_messages" USING btree ("wa_id");--> statement-breakpoint
CREATE INDEX "wa_messages_status_idx" ON "wa_messages" USING btree ("status");