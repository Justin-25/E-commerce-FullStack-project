import type { ReactNode } from "react";
import { Link } from "react-router";
import type { components } from "@/api/schema";
import { Icon } from "@/components/icons/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { SQUARE_PHOTO } from "@/lib/photo";

export type TopStore = components["schemas"]["TopStore"];

/** Figma "SectionHeader": H2 title, Body/S subtitle, and a "See all →" link at the bottom right. */
export function SectionHeader({ id, title, subtitle, link }: { id: string; title: string; subtitle?: ReactNode; link?: { to: string; label: string } }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={id} className="type-heading-h3 text-text-primary md:type-heading-h2">
          {title}
        </h2>
        {subtitle && <p className="type-body-s text-text-secondary">{subtitle}</p>}
      </div>
      {link && (
        <Link to={link.to} className="flex shrink-0 items-center gap-1 rounded-sm type-label-m text-text-primary hover:underline">
          {link.label}
          <Icon name="arrow-right" size={16} />
        </Link>
      )}
    </div>
  );
}

/**
 * The demo categories' photos (the API sends none): Figma's "Shop by category" tiles. A category without one gets a
 * quiet icon tile instead of a broken image.
 */
const CATEGORY_PHOTO: Record<string, string> = {
  electronics: "smartwatch",
  fashion: "sneakers",
  "bags-travel": "backpack",
  "home-kitchen": "pour-over-set",
  beauty: "perfume",
  "sports-fitness": "yoga-mat"
};
/** Phones and tablets name them in a word (Figma: "Bags", "Home", "Sports"). */
const SHORT: Record<string, string> = { "bags-travel": "Bags", "home-kitchen": "Home", "sports-fitness": "Sports" };

/** Figma "CategoryTile": a rounded photo and the name under it (Default 176 · Compact 104 on phones). */
export function CategoryTile({ slug, name }: { slug: string; name: string }) {
  const photo = CATEGORY_PHOTO[slug];
  return (
    <Link to={`/search?category=${encodeURIComponent(slug)}`} className="group flex flex-col items-center gap-2 rounded-lg md:gap-3">
      <span className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-bg-subtle transition-shadow duration-200 ease-out group-hover:shadow-md lg:rounded-xl">
        {photo ? <img src={`/images/products/${photo}.webp`} alt="" width={1024} height={1024} loading="lazy" decoding="async" className={SQUARE_PHOTO} /> : <Icon name="grid" size={28} className="text-icon-secondary" />}
      </span>
      <span className="text-center type-label-s text-text-primary lg:type-label-l">
        {SHORT[slug] ? (
          <>
            <span className="lg:hidden">{SHORT[slug]}</span>
            <span className="max-lg:hidden">{name}</span>
          </>
        ) : (
          name
        )}
      </span>
    </Link>
  );
}

const TONES = ["inverse", "accent", "inverse", "ai"] as const;

/** Figma "StoreCard": avatar, name (verified), "Electronics · ★ 4.9", three of its best sellers, Visit store. */
export function StoreCard({ store, index, className }: { store: TopStore; index: number; className?: string }) {
  const meta = [store.mainCategory?.name, store.rating.count > 0 ? `★ ${store.rating.avg.toFixed(1)}` : null].filter(Boolean).join(" · ");
  return (
    <article className={cn("flex flex-col gap-4 rounded-xl border border-border-default bg-bg-page p-5", className)}>
      <div className="flex items-center gap-3">
        <Avatar name={store.name} src={store.logoUrl} size="l" tone={TONES[index % TONES.length]} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="flex min-w-0 items-center gap-1 type-heading-h5 text-text-primary">
            <span className="truncate">{store.name}</span>
            <Icon name="badge-check" size={16} className="text-icon-ai" label="Verified seller" />
          </h3>
          {meta && <p className="type-body-xs text-text-secondary">{meta}</p>}
        </div>
      </div>
      {store.previews.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {store.previews.map((p) => (
            <li key={p.productId}>
              <Link to={`/products/${p.productId}`} className="block aspect-square overflow-hidden rounded-md bg-bg-subtle" aria-label={p.title}>
                {p.image && <img src={p.image.url} alt="" width={1024} height={1024} loading="lazy" decoding="async" className={SQUARE_PHOTO} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ButtonLink to={`/stores/${store.slug}`} variant="outline" fullWidth aria-label={`Visit store: ${store.name}`}>
        Visit store
      </ButtonLink>
    </article>
  );
}
