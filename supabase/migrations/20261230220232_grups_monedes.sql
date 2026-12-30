ALTER TYPE "public"."split_kind" ADD VALUE 'exchange';--> statement-breakpoint
ALTER TABLE "split_expenses" ADD COLUMN "currency" "base_currency";--> statement-breakpoint
ALTER TABLE "split_expenses" ADD COLUMN "exchange" jsonb;