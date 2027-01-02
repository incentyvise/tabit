-- People without a name or username used to be saved in a tab under their email
-- address, which everyone in the tab could see. Give them their current name instead.
UPDATE "tab_participant" p
SET "displayName" = coalesce(nullif(trim(u."name"), ''), '@' || nullif(u."username", ''), 'Member')
FROM "user" u
WHERE u."id" = p."userId" AND lower(p."displayName") = lower(u."email");--> statement-breakpoint
UPDATE "tab_event" e
SET "payload" = jsonb_set(e."payload", '{targetDisplayName}', to_jsonb(coalesce(nullif(trim(u."name"), ''), '@' || nullif(u."username", ''), 'Member')))
FROM "user" u
WHERE e."type" = 'placeholder_merged' AND lower(e."payload"->>'targetDisplayName') = lower(u."email");--> statement-breakpoint
UPDATE "expense_audit_log" a
SET "changes" = jsonb_set(a."changes", '{targetDisplayName}', to_jsonb(coalesce(nullif(trim(u."name"), ''), '@' || nullif(u."username", ''), 'Member')))
FROM "user" u
WHERE a."action" = 'placeholder_merge' AND lower(a."changes"->>'targetDisplayName') = lower(u."email");
