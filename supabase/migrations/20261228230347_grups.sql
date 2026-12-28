CREATE TYPE "public"."split_kind" AS ENUM('expense', 'transfer');--> statement-breakpoint
CREATE TABLE "split_entries" (
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"link_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	CONSTRAINT "split_entries_link_id_expense_id_pk" PRIMARY KEY("link_id","expense_id")
);
--> statement-breakpoint
ALTER TABLE "split_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "split_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" "split_kind" DEFAULT 'expense' NOT NULL,
	"concept" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"date" date NOT NULL,
	"paid_by" uuid NOT NULL,
	"shares" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "split_expenses_amount_positive" CHECK ("split_expenses"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "split_expenses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "split_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"name" text NOT NULL,
	"currency" "base_currency" DEFAULT 'EUR' NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "split_groups_token_unique" UNIQUE("token"),
	CONSTRAINT "split_groups_id_userId_unique" UNIQUE("id","user_id")
);
--> statement-breakpoint
ALTER TABLE "split_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "split_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"group_id" uuid,
	"host" text,
	"token" text,
	"member_id" uuid,
	"auto_add" boolean DEFAULT false NOT NULL,
	"category_id" uuid,
	"snapshot" jsonb,
	"snapshot_at" timestamp with time zone,
	"outbox" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "split_links_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "split_links_userId_groupId_unique" UNIQUE("user_id","group_id"),
	CONSTRAINT "split_links_userId_host_token_unique" UNIQUE("user_id","host","token"),
	CONSTRAINT "split_links_one_origin" CHECK (("split_links"."group_id" is not null) <> ("split_links"."host" is not null and "split_links"."token" is not null))
);
--> statement-breakpoint
ALTER TABLE "split_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "split_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "split_members_id_groupId_unique" UNIQUE("id","group_id")
);
--> statement-breakpoint
ALTER TABLE "split_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "split_entries" ADD CONSTRAINT "split_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_entries" ADD CONSTRAINT "split_entries_link_id_user_id_split_links_id_user_id_fk" FOREIGN KEY ("link_id","user_id") REFERENCES "public"."split_links"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_expenses" ADD CONSTRAINT "split_expenses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_expenses" ADD CONSTRAINT "split_expenses_group_id_user_id_split_groups_id_user_id_fk" FOREIGN KEY ("group_id","user_id") REFERENCES "public"."split_groups"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_expenses" ADD CONSTRAINT "split_expenses_paid_by_group_id_split_members_id_group_id_fk" FOREIGN KEY ("paid_by","group_id") REFERENCES "public"."split_members"("id","group_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_groups" ADD CONSTRAINT "split_groups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_links" ADD CONSTRAINT "split_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_links" ADD CONSTRAINT "split_links_group_id_user_id_split_groups_id_user_id_fk" FOREIGN KEY ("group_id","user_id") REFERENCES "public"."split_groups"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_links" ADD CONSTRAINT "split_links_category_id_user_id_categories_id_user_id_fk" FOREIGN KEY ("category_id","user_id") REFERENCES "public"."categories"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_members" ADD CONSTRAINT "split_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_members" ADD CONSTRAINT "split_members_group_id_user_id_split_groups_id_user_id_fk" FOREIGN KEY ("group_id","user_id") REFERENCES "public"."split_groups"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "split_expenses_group_id_date_index" ON "split_expenses" USING btree ("group_id","date");--> statement-breakpoint
CREATE INDEX "split_members_group_id_index" ON "split_members" USING btree ("group_id");--> statement-breakpoint
CREATE POLICY "split_entries_own_rows" ON "split_entries" AS PERMISSIVE FOR ALL TO "authenticated" USING ("split_entries"."user_id" = (select auth.uid())) WITH CHECK ("split_entries"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "split_expenses_own_rows" ON "split_expenses" AS PERMISSIVE FOR ALL TO "authenticated" USING ("split_expenses"."user_id" = (select auth.uid())) WITH CHECK ("split_expenses"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "split_groups_own_rows" ON "split_groups" AS PERMISSIVE FOR ALL TO "authenticated" USING ("split_groups"."user_id" = (select auth.uid())) WITH CHECK ("split_groups"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "split_links_own_rows" ON "split_links" AS PERMISSIVE FOR ALL TO "authenticated" USING ("split_links"."user_id" = (select auth.uid())) WITH CHECK ("split_links"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "split_members_own_rows" ON "split_members" AS PERMISSIVE FOR ALL TO "authenticated" USING ("split_members"."user_id" = (select auth.uid())) WITH CHECK ("split_members"."user_id" = (select auth.uid()));--> statement-breakpoint
-- Permís explícit: no depèn dels permisos per defecte del projecte de Supabase. La RLS continua limitant les files.
GRANT SELECT, INSERT, UPDATE, DELETE ON "split_groups" TO "authenticated";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "split_members" TO "authenticated";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "split_expenses" TO "authenticated";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "split_links" TO "authenticated";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "split_entries" TO "authenticated";
