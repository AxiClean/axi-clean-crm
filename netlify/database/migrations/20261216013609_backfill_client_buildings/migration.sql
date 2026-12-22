INSERT INTO "client_buildings" ("owner", "client_id", "source_location", "name")
SELECT "clients"."owner", "clients"."id", btrim(location->>'name'), btrim(location->>'name')
FROM "clients"
CROSS JOIN LATERAL jsonb_array_elements(COALESCE("clients"."locations", '[{"name":"Main location"}]'::jsonb)) AS location
WHERE btrim(location->>'name') <> ''
ON CONFLICT ("client_id", "source_location") DO NOTHING;
