-- Apply the AI analysis schema for databases that already ran the profile migration before the merge.
DO $$ BEGIN
  CREATE TYPE "public"."ai_analysis_status" AS ENUM('AVAILABLE', 'UNAVAILABLE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_ai_analyses" (
	"ticket_id" uuid PRIMARY KEY NOT NULL,
	"status" "ai_analysis_status" NOT NULL,
	"summary" text,
	"category" varchar(120),
	"possible_causes" text[],
	"troubleshooting_steps" text[],
	"possible_solutions" text[],
	"technician_assistance_reason" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_ai_feedback" (
	"ticket_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"helped" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_ai_feedback_ticket_user_unique" UNIQUE("ticket_id","user_id")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ticket_ai_analyses" ADD CONSTRAINT "ticket_ai_analyses_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ticket_ai_feedback" ADD CONSTRAINT "ticket_ai_feedback_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ticket_ai_feedback" ADD CONSTRAINT "ticket_ai_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
