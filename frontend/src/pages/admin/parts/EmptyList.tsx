import { Icon, type IconName } from "@/components/icons/Icon";
import { ButtonLink } from "@/components/ui/Button";

/** An Admin list with nothing in it: why, and the way back when a search or a page past the end is the reason. */
export function EmptyList({ icon, title, message, action }: { icon: IconName; title: string; message: string; action?: { label: string; to: string } }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name={icon} size={26} />
      </span>
      <h2 className="max-w-full type-heading-h4 break-words text-text-primary">{title}</h2>
      <p className="max-w-md type-body-s text-text-secondary">{message}</p>
      {action && (
        <ButtonLink to={action.to} variant="outline">
          {action.label}
        </ButtonLink>
      )}
    </div>
  );
}
