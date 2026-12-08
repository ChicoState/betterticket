ALTER TABLE "users" ADD COLUMN "about_me" varchar(500);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "contact_email" varchar(254);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "contact_phone" varchar(32);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "publish_email" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "publish_phone" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_object_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_avatar_id_unique" UNIQUE("avatar_id");
