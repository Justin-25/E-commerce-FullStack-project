-- The demo products' photos are served by the website as WebP (frontend F3a: 14 photos, 12–95 KB each instead of
-- 0.9–1.5 MB PNGs). Only the website's own demo addresses change ("/images/products/<name>.png"); sellers' Cloudinary
-- uploads (https://…) are left alone. Order items keep a copy of the photo address, so their copies change too.
UPDATE "product_images"
SET "url" = regexp_replace("url", '\.png$', '.webp')
WHERE "url" ~ '^/images/products/[a-z0-9-]+\.png$';

UPDATE "order_items"
SET "imageUrl" = regexp_replace("imageUrl", '\.png$', '.webp')
WHERE "imageUrl" ~ '^/images/products/[a-z0-9-]+\.png$';
