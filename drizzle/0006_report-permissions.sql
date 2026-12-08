INSERT INTO "permissions" ("name") VALUES ('reports:read') ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
INSERT INTO "permissions" ("name") VALUES ('reports:write') ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE p."name" = 'reports:read' AND r."name" IN ('operator', 'admin')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE p."name" = 'reports:write' AND r."name" IN ('operator', 'admin')
ON CONFLICT DO NOTHING;
