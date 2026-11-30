import { useParams } from "react-router";
import { INFO_TOPICS } from "@/components/layout/links";
import { ButtonLink } from "@/components/ui/Button";
import { Placeholder } from "./Placeholder";

/** Footer and header links for things a portfolio marketplace doesn't have (careers, gift cards, …): an honest page, not a 404. */
export function InfoPage() {
  const { topic = "" } = useParams();
  const title = INFO_TOPICS[topic];
  if (!title) return <Placeholder title="Page not found" milestone="F3" />;
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col items-center gap-3 px-4 py-16 text-center">
      <title>{`${title} · Vendora`}</title>
      <h1 className="type-heading-h2">{title}</h1>
      <p className="type-body-m text-text-secondary">
        Vendora is a portfolio project, so this page isn't part of the demo. Everything for shopping, selling and running the marketplace is.
      </p>
      <ButtonLink to="/" variant="secondary" className="mt-3">
        Back to shopping
      </ButtonLink>
    </section>
  );
}
