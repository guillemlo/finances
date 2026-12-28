CREATE TYPE "public"."tax_country" AS ENUM('es', 'il');--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "tax_country" "tax_country";