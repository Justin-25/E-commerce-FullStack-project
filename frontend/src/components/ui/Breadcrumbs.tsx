import { Link } from "react-router";
import { Icon } from "@/components/icons/Icon";

/** Desktop: "Home › Electronics › Headphones › AuraSound Pro…" (the last one is this page; long names are cut short). */
export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="max-lg:hidden">
      <ol className="flex flex-wrap items-center gap-2 type-body-s">
        {items.map((item, i) => (
          <li key={i} className="flex min-w-0 items-center gap-2">
            {i > 0 && <Icon name="chevron-right" size={14} className="text-icon-secondary" />}
            {item.to ? (
              <Link to={item.to} className="rounded-sm text-text-secondary hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="max-w-[48ch] truncate type-label-m text-text-primary">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
