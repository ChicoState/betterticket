CREATE TABLE "ticket_update_reads" (
	"user_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"seen_through" timestamp with time zone NOT NULL,
	CONSTRAINT "ticket_update_reads_user_id_ticket_id_pk" PRIMARY KEY("user_id","ticket_id")
);
--> statement-breakpoint
ALTER TABLE "ticket_update_reads" ADD CONSTRAINT "ticket_update_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_update_reads" ADD CONSTRAINT "ticket_update_reads_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;