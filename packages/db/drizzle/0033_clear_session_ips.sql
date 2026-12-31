-- Tab no longer keeps IP addresses. New sessions are saved without one.
UPDATE "session" SET "ipAddress" = NULL WHERE "ipAddress" IS NOT NULL;
