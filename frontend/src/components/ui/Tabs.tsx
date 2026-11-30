import * as RadixTabs from "@radix-ui/react-tabs";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

// The tab row from the account, Seller Center and Admin screens: 28 px apart over a 1 px line; the active tab is
// Label/M in navy with a 2 px navy underline, the others Body/S in grey. Radix handles arrow keys and the ARIA roles.

export const Tabs = RadixTabs.Root;

export function TabsList({ className, ...rest }: ComponentProps<typeof RadixTabs.List>) {
  return (
    <RadixTabs.List
      className={cn("flex gap-7 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-border-default)] [scrollbar-width:none]", className)}
      {...rest}
    />
  );
}

export function TabsTrigger({ className, ...rest }: ComponentProps<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(
        "shrink-0 whitespace-nowrap py-3 type-body-s text-text-secondary hover:text-text-primary",
        "data-[state=active]:type-label-m data-[state=active]:text-text-primary data-[state=active]:shadow-[inset_0_-2px_0_var(--color-border-focus)]",
        "focus-visible:outline-offset-[-2px]",
        className
      )}
      {...rest}
    />
  );
}

export function TabsContent({ className, ...rest }: ComponentProps<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cn("outline-none", className)} {...rest} />;
}
