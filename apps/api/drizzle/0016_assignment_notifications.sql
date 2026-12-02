CREATE TYPE "public"."notification_type" AS ENUM('STATUS_CHANGE', 'ASSIGNED', 'UNASSIGNED');--> statement-breakpoint
ALTER TABLE "notifications" ALTER COLUMN "previous_status" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ALTER COLUMN "new_status" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "type" "notification_type" DEFAULT 'STATUS_CHANGE' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_statuses_check" CHECK (("notifications"."type" = 'STATUS_CHANGE' and "notifications"."previous_status" is not null and "notifications"."new_status" is not null) or ("notifications"."type" <> 'STATUS_CHANGE' and "notifications"."previous_status" is null and "notifications"."new_status" is null));