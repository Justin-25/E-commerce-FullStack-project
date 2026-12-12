import { PageActions } from "@/components/layout/PageActions";
import { Badge } from "@/components/ui/Badge";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { needPersonText, PAYOUTS_PATH, REFUNDS_PATH } from "./moneyState";

/** The top of both pages (Figma): the "Finance" badge beside the title, and the tabs "Payouts" and "Refunds (2 need a person)". */
export function MoneyTop({ current, needPerson }: { current: "payouts" | "refunds"; needPerson: number | undefined }) {
  return (
    <>
      <PageActions>
        <Badge>Finance</Badge>
      </PageActions>
      <LinkTabs
        label="Payouts and refunds"
        countOnPhones
        tabs={[
          { key: "payouts", to: PAYOUTS_PATH, label: "Payouts", current: current === "payouts" },
          { key: "refunds", to: REFUNDS_PATH, label: "Refunds", count: needPersonText(needPerson), current: current === "refunds" }
        ]}
      />
    </>
  );
}
