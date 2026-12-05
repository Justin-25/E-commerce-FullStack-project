import { useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { cn } from "@/lib/cn";
import { SQUARE_PHOTO } from "@/lib/photo";

type Photo = { url?: string; alt?: string };

const MAX_THUMBS = 4;

/**
 * Figma's photos. Desktop: the thumbnails in a column (three and "+4" when there are more; pressing it shows the rest)
 * beside the big photo. Phones and tablets: swipe through them (CSS scroll snap, no library), with "1 / 7" and dots.
 * Never moves on its own. `overlay` holds the deal badge and the heart and share buttons, drawn on the photo.
 */
export function Gallery({ photos, title, desktop, badge, actions }: { photos: Photo[]; title: string; desktop: boolean; badge?: ReactNode; actions: ReactNode }) {
  const list = photos.filter((p): p is { url: string; alt?: string } => Boolean(p.url));
  return desktop ? <DesktopGallery photos={list} title={title} badge={badge} actions={actions} /> : <SwipeGallery photos={list} title={title} badge={badge} actions={actions} />;
}

const frame = "relative aspect-square overflow-hidden bg-bg-subtle";

function NoPhoto() {
  return (
    <span className="flex size-full items-center justify-center">
      <Icon name="package" size={48} className="text-icon-secondary" label="No photo yet" />
    </span>
  );
}

function DesktopGallery({ photos, title, badge, actions }: { photos: { url: string; alt?: string }[]; title: string; badge?: ReactNode; actions: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const shown = photos[index] ?? photos[0];
  const cut = !showAll && photos.length > MAX_THUMBS;
  const thumbs = cut ? photos.slice(0, MAX_THUMBS - 1) : photos;
  return (
    <div className="flex gap-4">
      {photos.length > 1 && (
        <ul aria-label="Photos" className="flex w-18 shrink-0 flex-col gap-3">
          {thumbs.map((p, i) => (
            <li key={`${p.url}-${i}`}>
              <button
                type="button"
                aria-label={`Photo ${i + 1} of ${photos.length}`}
                aria-current={i === index || undefined}
                onClick={() => setIndex(i)}
                // A border (not an inset ring) so the photo sits inside it instead of covering it.
                className={cn(
                  "block size-18 overflow-hidden rounded-lg bg-bg-subtle transition-shadow duration-150 ease-vendora",
                  i === index ? "border-2 border-border-focus" : "border border-border-default hover:shadow-md"
                )}
              >
                <img src={p.url} alt="" width={1024} height={1024} decoding="async" className={SQUARE_PHOTO} />
              </button>
            </li>
          ))}
          {cut && (
            <li>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="flex size-18 items-center justify-center rounded-lg bg-bg-muted type-label-m text-text-secondary hover:bg-bg-subtle"
              >
                +{photos.length - (MAX_THUMBS - 1)}
                <span className="sr-only"> more photos</span>
              </button>
            </li>
          )}
        </ul>
      )}
      <div className={cn(frame, "min-w-0 flex-1 rounded-xl")}>
        {shown ? <img src={shown.url} alt={shown.alt || title} width={1024} height={1024} fetchPriority="high" className={SQUARE_PHOTO} /> : <NoPhoto />}
        {badge && <span className="absolute left-4 top-4">{badge}</span>}
        <div className="absolute right-4 top-4 flex flex-col gap-2">{actions}</div>
      </div>
    </div>
  );
}

function SwipeGallery({ photos, title, badge, actions }: { photos: { url: string; alt?: string }[]; title: string; badge?: ReactNode; actions: ReactNode }) {
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLUListElement>(null);
  const many = photos.length > 1;
  return (
    <div className={cn(frame, "-mx-4 md:mx-0 md:rounded-xl")}>
      {photos.length === 0 ? (
        <NoPhoto />
      ) : (
        <ul
          ref={strip}
          // A region the keyboard can reach, so arrow keys scroll it too (not only fingers).
          tabIndex={many ? 0 : undefined}
          aria-label={many ? `Photos, ${index + 1} of ${photos.length}` : undefined}
          onScroll={(e) => {
            const el = e.currentTarget;
            setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
          }}
          className="flex size-full snap-x snap-mandatory overflow-x-auto outline-none [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-border-focus"
        >
          {photos.map((p, i) => (
            <li key={`${p.url}-${i}`} className="size-full shrink-0 snap-center">
              <img
                src={p.url}
                alt={p.alt || title}
                width={1024}
                height={1024}
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : undefined}
                decoding="async"
                className={SQUARE_PHOTO}
              />
            </li>
          ))}
        </ul>
      )}
      {badge && <span className="absolute left-4 top-4">{badge}</span>}
      <div className="absolute right-4 top-4 flex flex-col gap-2">{actions}</div>
      {many && (
        <>
          <span aria-hidden className="absolute bottom-4 right-4 rounded-full bg-bg-inverse/85 px-2.5 py-1 type-label-s text-text-inverse">
            {index + 1} / {photos.length}
          </span>
          <span aria-hidden className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full bg-bg-page/90 px-2.5 py-1.5">
            {photos.map((p, i) => (
              <span key={`${p.url}-${i}`} className={cn("size-1.5 rounded-full transition-colors duration-150", i === index ? "bg-bg-inverse" : "bg-border-strong")} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}
