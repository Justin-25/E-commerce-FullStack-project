/**
 * A page that a later milestone builds (F1a has every route in place, so links, layouts and guards can be tested now).
 * In Seller Center and Admin the layout's top bar already shows the title as the page heading (`headingInLayout`).
 */
export function Placeholder({ title, milestone, headingInLayout = false }: { title: string; milestone: string; headingInLayout?: boolean }) {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-16 text-center">
      {!headingInLayout && (
        <>
          <title>{`${title} · Vendora`}</title>
          <h1 className="type-heading-h2">{title}</h1>
        </>
      )}
      <p className="mt-2 type-body-s text-text-secondary">This page is built in {milestone}.</p>
    </section>
  );
}
