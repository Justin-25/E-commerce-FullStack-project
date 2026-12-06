-- Marks the seeded demo stores (prisma/demo-data.ts), so a background job can keep their deals running
-- (src/modules/catalog/demoDeals.ts). Real sellers' stores stay false and are never touched by that job.
ALTER TABLE "stores" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- A store counts as demo only if BOTH its address and its owner's email are the seed's
-- (example.com can't receive the sign-up code, so no real seller has one of these emails).
UPDATE "stores" AS s
SET "isDemo" = true
FROM "users" AS u
WHERE u.id = s."ownerId"
  AND (s.slug, u.email) IN (
    ('soundcraft-audio', 'soundcraft@example.com'),
    ('nova-wearables', 'nova@example.com'),
    ('peak-outdoors', 'peak@example.com'),
    ('hearth-home', 'hearth@example.com'),
    ('glow-lab', 'glowlab@example.com'),
    ('northbound-goods', 'northbound@example.com'),
    ('sol-co', 'solco@example.com')
  );
