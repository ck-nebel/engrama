CREATE TYPE "public"."course_modality" AS ENUM('presencial', 'ead');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "course_modality" "course_modality";