-- The demo catalog (prisma/demo-data.ts) never said what its products' options differ by, so every product page said
-- "Color:", also for shoe sizes, sunglass lenses and ring sizes. This names them (VARIANT_LABELS in demo-data.ts; a test
-- keeps the two in step) in the seeded demo stores only, and only while the label is still the default "Color": a
-- seller's own choice is never changed. Nothing else about the products changes.
UPDATE "products" AS p
SET "variantLabel" = l.label
FROM "stores" AS s,
  (VALUES
    ('nova-wearables', 'pulse-fit-5', 'Size · Color'),
    ('nova-wearables', 'pulse-fit-5-45', 'Size · Color'),
    ('nova-wearables', 'nova-ring', 'Ring size'),
    ('peak-outdoors', 'stride-air-knit', 'Color · Size'),
    ('peak-outdoors', 'stride-trail-wp', 'Color · Size'),
    ('sol-co', 'lakad-canvas', 'Color · Size'),
    ('peak-outdoors', 'court-pro', 'Color · Size'),
    ('sol-co', 'kidlit-light-up', 'Color · Size'),
    ('peak-outdoors', 'swift-racer', 'Color · Size'),
    ('sol-co', 'riviera-tortoise', 'Frame · Lens'),
    ('sol-co', 'coastline-aviator', 'Frame · Lens'),
    ('sol-co', 'retro-round', 'Frame · Lens'),
    ('glow-lab', 'vitamin-c-serum-30', 'Size'),
    ('glow-lab', 'niacinamide-serum', 'Size'),
    ('glow-lab', 'hyaluronic-toner', 'Size'),
    ('glow-lab', 'sunscreen-serum-spf50', 'Size'),
    ('glow-lab', 'gentle-retinol-night', 'Size'),
    ('glow-lab', 'calamansi-face-oil', 'Size'),
    ('glow-lab', 'rose-veil-edp-50', 'Size'),
    ('glow-lab', 'sampaguita-edp-50', 'Size'),
    ('sol-co', 'coastal-cologne-100', 'Size'),
    ('glow-lab', 'oud-amber-edp-50', 'Size')
  ) AS l(store, slug, label)
WHERE s.id = p."storeId"
  AND s."isDemo"
  AND s.slug = l.store
  AND p.slug = l.slug
  AND p."variantLabel" = 'Color';

-- The ring's options become "US 7", "US 8", "US 9" (label "Ring size"), so a cart line reads on its own. Only while they
-- still have the seed's old names. Order items keep their own copy of the name, so past orders still say "Size 7".
UPDATE "product_variants" AS v
SET "name" = l.name
FROM "stores" AS s,
  (VALUES
    ('NW-RING-7', 'Size 7', 'US 7'),
    ('NW-RING-8', 'Size 8', 'US 8'),
    ('NW-RING-9', 'Size 9', 'US 9')
  ) AS l(sku, old, name)
WHERE s.id = v."storeId"
  AND s."isDemo"
  AND s.slug = 'nova-wearables'
  AND v.sku = l.sku
  AND v."name" = l.old;
