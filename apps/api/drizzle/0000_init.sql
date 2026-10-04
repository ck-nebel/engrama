CREATE TYPE "public"."assignment_phase" AS ENUM('closed', 'pre', 'post');--> statement-breakpoint
CREATE TYPE "public"."bloom_level" AS ENUM('remember', 'understand', 'apply', 'analyze', 'evaluate', 'create');--> statement-breakpoint
CREATE TYPE "public"."card_origin" AS ENUM('llm', 'demo', 'user');--> statement-breakpoint
CREATE TYPE "public"."card_status" AS ENUM('active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."grading_method" AS ENUM('exact', 'llm', 'heuristic', 'self');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."question_type" AS ENUM('multiple_choice', 'true_false', 'short_answer');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('student', 'evaluator', 'researcher');--> statement-breakpoint
CREATE TYPE "public"."session_mode" AS ENUM('scheduled', 'practice');--> statement-breakpoint
CREATE TYPE "public"."source_type" AS ENUM('text', 'pdf', 'docx', 'txt');--> statement-breakpoint
CREATE TYPE "public"."study_group" AS ENUM('experimental', 'control');--> statement-breakpoint
CREATE TYPE "public"."test_phase" AS ENUM('pre', 'post');--> statement-breakpoint
CREATE TABLE "cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"generation_job_id" uuid,
	"origin" "card_origin" DEFAULT 'llm' NOT NULL,
	"type" "question_type" NOT NULL,
	"bloom_level" "bloom_level" NOT NULL,
	"difficulty" smallint DEFAULT 3 NOT NULL,
	"topic" varchar(120) DEFAULT 'Geral' NOT NULL,
	"question" text NOT NULL,
	"options" jsonb,
	"correct_option" smallint,
	"answer" text NOT NULL,
	"key_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"explanation" text DEFAULT '' NOT NULL,
	"source_excerpt" text DEFAULT '' NOT NULL,
	"fidelity_score" double precision,
	"status" "card_status" DEFAULT 'active' NOT NULL,
	"flagged" boolean DEFAULT false NOT NULL,
	"flag_reason" text,
	"repetitions" integer DEFAULT 0 NOT NULL,
	"ease_factor" double precision DEFAULT 2.5 NOT NULL,
	"interval_days" integer DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone,
	"last_reviewed_at" timestamp with time zone,
	"review_count" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "generation_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"provider" varchar(40) NOT NULL,
	"model" varchar(120) NOT NULL,
	"prompt_version" varchar(20) NOT NULL,
	"params" jsonb NOT NULL,
	"chunks_total" integer DEFAULT 0 NOT NULL,
	"chunks_done" integer DEFAULT 0 NOT NULL,
	"questions_created" integer DEFAULT 0 NOT NULL,
	"questions_rejected" integer DEFAULT 0 NOT NULL,
	"rejection_reasons" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"key_concepts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "materials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"subject" varchar(80),
	"content" text NOT NULL,
	"source_type" "source_type" DEFAULT 'text' NOT NULL,
	"source_filename" varchar(255),
	"word_count" integer DEFAULT 0 NOT NULL,
	"evaluation_pool" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" uuid NOT NULL,
	"evaluator_id" uuid NOT NULL,
	"relevance" smallint NOT NULL,
	"fidelity" smallint NOT NULL,
	"clarity" smallint NOT NULL,
	"difficulty_adequacy" smallint NOT NULL,
	"bloom_agrees" boolean NOT NULL,
	"suggested_bloom" "bloom_level",
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retention_test_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"selected_option" smallint,
	"user_answer" text,
	"is_correct" boolean,
	"score" double precision DEFAULT 0 NOT NULL,
	"grading_method" "grading_method" NOT NULL,
	"feedback" text,
	"overridden_by_id" uuid
);
--> statement-breakpoint
CREATE TABLE "retention_test_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"test_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"open_phase" "assignment_phase" DEFAULT 'closed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retention_test_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"test_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"phase" "test_phase" NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"score" double precision,
	"total" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retention_test_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"test_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"type" "question_type" NOT NULL,
	"bloom_level" "bloom_level" NOT NULL,
	"difficulty" smallint DEFAULT 3 NOT NULL,
	"topic" varchar(120) DEFAULT 'Geral' NOT NULL,
	"question" text NOT NULL,
	"options" jsonb,
	"correct_option" smallint,
	"answer" text NOT NULL,
	"key_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"explanation" text DEFAULT '' NOT NULL,
	"source_excerpt" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retention_tests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text,
	"source_text" text NOT NULL,
	"created_by_id" uuid,
	"generation_status" "job_status" DEFAULT 'queued' NOT NULL,
	"generation_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"session_id" uuid,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"rated_at" timestamp with time zone,
	"is_redrill" boolean DEFAULT false NOT NULL,
	"is_practice" boolean DEFAULT false NOT NULL,
	"was_new" boolean DEFAULT false NOT NULL,
	"selected_option" smallint,
	"user_answer" text,
	"gave_up" boolean DEFAULT false NOT NULL,
	"is_correct" boolean,
	"grading_method" "grading_method" NOT NULL,
	"grading_score" double precision,
	"grading_feedback" text,
	"response_time_ms" integer,
	"suggested_quality" smallint,
	"quality" smallint,
	"prev_repetitions" integer,
	"prev_ease_factor" double precision,
	"prev_interval_days" integer,
	"new_repetitions" integer,
	"new_ease_factor" double precision,
	"new_interval_days" integer,
	"due_at_before" timestamp with time zone,
	"next_due_at" timestamp with time zone,
	"days_late" integer,
	"predicted_recall" double precision,
	"question_type" "question_type" NOT NULL,
	"bloom_level" "bloom_level" NOT NULL,
	"difficulty" smallint NOT NULL,
	"material_id" uuid
);
--> statement-breakpoint
CREATE TABLE "study_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"mode" "session_mode" DEFAULT 'scheduled' NOT NULL,
	"material_ids" jsonb,
	"card_ids" jsonb NOT NULL,
	"cards_planned" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sus_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"answers" jsonb NOT NULL,
	"score" double precision NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"email" varchar(254) NOT NULL,
	"password_hash" text NOT NULL,
	"role" "role" DEFAULT 'student' NOT NULL,
	"participant_code" varchar(16) NOT NULL,
	"study_group" "study_group",
	"timezone" varchar(64) DEFAULT 'America/Sao_Paulo' NOT NULL,
	"day_start_hour" smallint DEFAULT 4 NOT NULL,
	"new_cards_per_day" smallint DEFAULT 20 NOT NULL,
	"max_reviews_per_day" smallint DEFAULT 200 NOT NULL,
	"hide_options_first" boolean DEFAULT false NOT NULL,
	"consent_at" timestamp with time zone,
	"last_active_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_generation_job_id_generation_jobs_id_fk" FOREIGN KEY ("generation_job_id") REFERENCES "public"."generation_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_jobs" ADD CONSTRAINT "generation_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_jobs" ADD CONSTRAINT "generation_jobs_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materials" ADD CONSTRAINT "materials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_evaluations" ADD CONSTRAINT "question_evaluations_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_evaluations" ADD CONSTRAINT "question_evaluations_evaluator_id_users_id_fk" FOREIGN KEY ("evaluator_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_answers" ADD CONSTRAINT "retention_test_answers_attempt_id_retention_test_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."retention_test_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_answers" ADD CONSTRAINT "retention_test_answers_item_id_retention_test_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."retention_test_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_answers" ADD CONSTRAINT "retention_test_answers_overridden_by_id_users_id_fk" FOREIGN KEY ("overridden_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_assignments" ADD CONSTRAINT "retention_test_assignments_test_id_retention_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."retention_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_assignments" ADD CONSTRAINT "retention_test_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_attempts" ADD CONSTRAINT "retention_test_attempts_assignment_id_retention_test_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."retention_test_assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_attempts" ADD CONSTRAINT "retention_test_attempts_test_id_retention_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."retention_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_attempts" ADD CONSTRAINT "retention_test_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_test_items" ADD CONSTRAINT "retention_test_items_test_id_retention_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."retention_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_tests" ADD CONSTRAINT "retention_tests_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_session_id_study_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."study_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sus_responses" ADD CONSTRAINT "sus_responses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cards_user_due_idx" ON "cards" USING btree ("user_id","due_at");--> statement-breakpoint
CREATE INDEX "cards_material_idx" ON "cards" USING btree ("material_id");--> statement-breakpoint
CREATE INDEX "generation_jobs_material_idx" ON "generation_jobs" USING btree ("material_id");--> statement-breakpoint
CREATE INDEX "materials_user_idx" ON "materials" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "question_evaluations_unique" ON "question_evaluations" USING btree ("card_id","evaluator_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retention_test_answers_unique" ON "retention_test_answers" USING btree ("attempt_id","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retention_test_assignments_unique" ON "retention_test_assignments" USING btree ("test_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retention_test_attempts_unique" ON "retention_test_attempts" USING btree ("assignment_id","phase");--> statement-breakpoint
CREATE INDEX "retention_test_items_test_idx" ON "retention_test_items" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "reviews_user_time_idx" ON "reviews" USING btree ("user_id","answered_at");--> statement-breakpoint
CREATE INDEX "reviews_card_idx" ON "reviews" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "reviews_session_idx" ON "reviews" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "study_sessions_user_idx" ON "study_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_participant_code_unique" ON "users" USING btree ("participant_code");