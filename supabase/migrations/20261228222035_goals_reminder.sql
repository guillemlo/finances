CREATE TABLE "savings_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"name" text NOT NULL,
	"target_amount" numeric(14, 2) NOT NULL,
	"saved_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"account_id" uuid,
	"target_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "savings_goals_target_positive" CHECK ("savings_goals"."target_amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "savings_goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "evening_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_account_id_user_id_accounts_id_user_id_fk" FOREIGN KEY ("account_id","user_id") REFERENCES "public"."accounts"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "savings_goals_user_id_index" ON "savings_goals" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "savings_goals_own_rows" ON "savings_goals" AS PERMISSIVE FOR ALL TO "authenticated" USING ("savings_goals"."user_id" = (select auth.uid())) WITH CHECK ("savings_goals"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Permís explícit: no depèn dels permisos per defecte del projecte de Supabase. La RLS continua limitant les files.
GRANT SELECT, INSERT, UPDATE, DELETE ON "savings_goals" TO "authenticated";
