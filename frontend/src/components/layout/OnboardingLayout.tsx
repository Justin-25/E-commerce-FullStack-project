import { Outlet } from "react-router";
import { Logo } from "@/components/brand/Logo";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { CONTAINER } from "./links";
import { SkipLink } from "./SkipLink";

/** Figma "Seller Onboarding": a 72 px top bar (logo, "Seller Center" tag, "Save and exit") over a light grey page. */
export function OnboardingLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg-subtle">
      <SkipLink />
      <header className="border-b border-border-default bg-bg-page">
        <div className={cn(CONTAINER, "flex h-14 items-center gap-3 lg:h-18")}>
          <Logo />
          <Badge variant="bestseller" className="max-sm:hidden">
            Seller Center
          </Badge>
          <span className="flex-1" />
          <ButtonLink to="/" variant="ghost">
            Save and exit
          </ButtonLink>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
    </div>
  );
}
