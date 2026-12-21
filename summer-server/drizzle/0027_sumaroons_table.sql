-- Sumaroons (תמציתוניות) move out of `summaries` into their own table: a link, a date and content, nothing else.
-- They take their running summary's permissions; only its editors write them.

CREATE TABLE "sumaroons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"running_summary_id" uuid NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"date" date NOT NULL,
	"content_html" text DEFAULT '' NOT NULL,
	"content_text" text DEFAULT '' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sumaroons" ADD CONSTRAINT "sumaroons_running_summary_id_summaries_id_fk" FOREIGN KEY ("running_summary_id") REFERENCES "public"."summaries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sumaroons" ADD CONSTRAINT "sumaroons_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sumaroons_running_date_idx" ON "sumaroons" USING btree ("running_summary_id","date","id");--> statement-breakpoint
CREATE INDEX "sumaroons_created_by_index" ON "sumaroons" USING btree ("created_by");--> statement-breakpoint

-- Published sumaroons move over (same ids); the event date becomes a calendar day in the app's time zone (the time of
-- day is dropped), kept inside the running summary's range. Drafts are not moved: they are deleted below.
INSERT INTO "sumaroons" ("id", "running_summary_id", "link", "date", "content_html", "content_text", "created_by", "created_at", "updated_at")
SELECT s.id, s.parent_id, coalesce(s.link, ''),
       least(greatest(coalesce(s.event_date, s.created_at) AT TIME ZONE 'Asia/Jerusalem', p.range_start), p.range_end)::date,
       s.content_html, s.content_text, s.created_by, s.created_at, s.updated_at
FROM "summaries" s JOIN "summaries" p ON p.id = s.parent_id
WHERE s.kind = 'sumaroon' AND NOT s.is_draft;
--> statement-breakpoint

-- The permission rule no longer has sumaroons to skip (it compares with 'sumaroon', which the new enum lacks).
CREATE OR REPLACE FUNCTION summer_check_summary_permissions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  sid uuid;
BEGIN
  -- IF, not CASE: PL/pgSQL only resolves NEW/OLD fields in the branch that runs.
  IF TG_TABLE_NAME = 'summaries' THEN sid := NEW.id; ELSE sid := OLD.summary_id; END IF;
  IF EXISTS (SELECT 1 FROM summaries s WHERE s.id = sid AND NOT s.is_draft)
     AND NOT EXISTS (SELECT 1 FROM summary_permissions sp WHERE sp.summary_id = sid) THEN
    RAISE EXCEPTION 'published summary % must have at least one permission', sid USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint

-- The old rows go, with everything hanging off them (permissions, editors, labels, fields, tags, comments, files,
-- notifications, alert hits… all cascade). Attachment bytes on disk are removed by `npm run files:clean`.
DELETE FROM "summaries" WHERE kind = 'sumaroon';
--> statement-breakpoint
-- Run the deferred permission checks those deletes queued now, so the ALTERs below see no pending trigger events.
SET CONSTRAINTS ALL IMMEDIATE;
--> statement-breakpoint

-- Saved searches (queries, alerts) that asked for sumaroons by kind no longer can.
UPDATE "queries" SET "search" = jsonb_set("search", '{kinds}',
  coalesce((SELECT jsonb_agg(k) FROM jsonb_array_elements("search"->'kinds') k WHERE k <> '"sumaroon"'), '[]'::jsonb))
WHERE jsonb_typeof("search"->'kinds') = 'array' AND "search"->'kinds' ? 'sumaroon';
--> statement-breakpoint

-- 0006's sumaroon-only rules (kind/parent immutable, parent must be running, none in folders or collections).
DROP TRIGGER IF EXISTS "summaries_kind_rules" ON "summaries";--> statement-breakpoint
DROP TRIGGER IF EXISTS "folder_summaries_no_sumaroons" ON "folder_summaries";--> statement-breakpoint
DROP FUNCTION IF EXISTS summer_check_summary_kind();--> statement-breakpoint
DROP FUNCTION IF EXISTS summer_check_folder_member();--> statement-breakpoint
DROP FUNCTION IF EXISTS summer_check_collection_member();--> statement-breakpoint

ALTER TABLE "summaries" DROP CONSTRAINT "summaries_sumaroon_has_parent";--> statement-breakpoint
ALTER TABLE "summaries" DROP CONSTRAINT "summaries_link_only_sumaroon";--> statement-breakpoint
ALTER TABLE "summaries" DROP CONSTRAINT "summaries_parent_id_summaries_id_fk";--> statement-breakpoint
DROP INDEX "summaries_parent_idx";--> statement-breakpoint
ALTER TABLE "summaries" DROP COLUMN "parent_id";--> statement-breakpoint
ALTER TABLE "summaries" DROP COLUMN "link";--> statement-breakpoint

-- The enum loses 'sumaroon'. The range CHECK compares kind with the old type, so it is dropped and added back around the swap.
ALTER TABLE "summaries" DROP CONSTRAINT "summaries_range_only_running";--> statement-breakpoint
ALTER TABLE "summaries" ALTER COLUMN "kind" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "summaries" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."summary_kind";--> statement-breakpoint
CREATE TYPE "public"."summary_kind" AS ENUM('summary', 'running');--> statement-breakpoint
ALTER TABLE "summaries" ALTER COLUMN "kind" SET DATA TYPE "public"."summary_kind" USING "kind"::"public"."summary_kind";--> statement-breakpoint
ALTER TABLE "summaries" ALTER COLUMN "kind" SET DEFAULT 'summary'::"public"."summary_kind";--> statement-breakpoint
ALTER TABLE "summaries" ADD CONSTRAINT "summaries_range_only_running" CHECK (case when "summaries"."kind" = 'running' then "summaries"."range_start" is not null and "summaries"."range_end" is not null and "summaries"."range_start" <= "summaries"."range_end"
               else "summaries"."range_start" is null and "summaries"."range_end" is null end);--> statement-breakpoint

-- A sumaroon belongs to a running summary and is dated inside its range…
CREATE FUNCTION summer_check_sumaroon() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM summaries p WHERE p.id = NEW.running_summary_id AND p.kind = 'running'
                 AND NEW.date BETWEEN p.range_start AND p.range_end) THEN
    RAISE EXCEPTION 'sumaroon % must belong to a running summary and be dated inside its range', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER sumaroons_fit_running
  BEFORE INSERT OR UPDATE OF running_summary_id, date ON sumaroons
  FOR EACH ROW EXECUTE FUNCTION summer_check_sumaroon();
--> statement-breakpoint

-- …which stays a running summary whose range covers them all.
CREATE FUNCTION summer_check_running_keeps_sumaroons() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM sumaroons m WHERE m.running_summary_id = NEW.id
             AND (NEW.kind <> 'running' OR m.date NOT BETWEEN NEW.range_start AND NEW.range_end)) THEN
    RAISE EXCEPTION 'running summary % has sumaroons outside its range', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER summaries_running_keeps_sumaroons
  BEFORE UPDATE OF kind, range_start, range_end ON summaries
  FOR EACH ROW EXECUTE FUNCTION summer_check_running_keeps_sumaroons();
