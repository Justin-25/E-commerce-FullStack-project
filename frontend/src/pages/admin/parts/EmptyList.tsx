import { Icon, type IconName } from "@/components/icons/Icon";
import { ButtonLink } from "@/components/ui/Button";

type Way = { label: string; to: string };

/**
 * An Admin list with nothing in it: why, and the way back when a search or a page past the end is the reason. `also`:
 * another list the search may have been meant for.
 */
export function EmptyList({ icon, title, message, action, also }: { icon: IconName; title: string; message: string; action?: Way; also?: Way }) {
  const ways = [action, also].filter((w) => w !== undefined);
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name={icon} size={26} />
      </span>
      <h2 className="max-w-full type-heading-h4 break-words text-text-primary">{title}</h2>
      <p className="max-w-md type-body-s text-text-secondary">{message}</p>
      {ways.length > 0 && (
        <div className="flex flex-wrap justify-center gap-3">
          {ways.map((w) => (
            <ButtonLink key={w.to} to={w.to} variant="outline">
              {w.label}
            </ButtonLink>
          ))}
        </div>
      )}
    </div>
  );
}
