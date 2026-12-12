// Vendora AI writes "Markdown-light": **bold**, "- " bullets and links to pages of this site (/products/…, /orders/VD-…).
// This turns that text into pieces React draws, so an answer can never put HTML or an outside link on the page.
// Unit-tested in answerText.test.ts.

export type Inline = { type: "text"; text: string } | { type: "bold"; parts: Inline[] } | { type: "link"; text: string; to: string };
export type Block = { type: "p"; parts: Inline[] } | { type: "ul"; items: Inline[][] } | { type: "table"; id: string };

/** Only a path on this site ("/products/…"); "//evil.example" and "/\evil.example" would leave it. */
const ON_THIS_SITE = /^\/(?![/\\])[^\s\\]*$/;
const BULLET = /^\s*[-*•]\s+/;
const HEADING = /^#{1,6}\s+/;
const TABLE = /^\s*\[\[table:([\w-]+)\]\]\s*$/;

function inline(text: string): Inline[] {
  const parts: Inline[] = [];
  const add = (t: string) => {
    if (t) parts.push({ type: "text", text: t });
  };
  let from = 0;
  for (const m of text.matchAll(/\*\*(.+?)\*\*|\[([^[\]]*)\]\(((?:[^()\s]|\([^()\s]*\))*)\)/g)) {
    add(text.slice(from, m.index));
    from = m.index + m[0].length;
    if (m[1] !== undefined) parts.push({ type: "bold", parts: inline(m[1]) });
    else {
      const label = (m[2] ?? "").replaceAll("**", "");
      const to = m[3] ?? "";
      // A link to anywhere else keeps its words, without the address.
      if (ON_THIS_SITE.test(to)) parts.push({ type: "link", text: label, to });
      else add(label);
    }
  }
  add(text.slice(from));
  return parts;
}

/** While the answer is being written it can end halfway through a link, a **bold** word or a table marker: tidy that end. */
function tidyEnd(text: string): string {
  const tidy = text
    .replace(/\[\[[^\]\n]*\]?$/, "")
    .replace(/\[([^\]\n]*)(?:\](?:\([^)\n]*)?)?$/, "$1")
    .replace(/(?<!\*)\*$/, "");
  const lastLine = tidy.slice(tidy.lastIndexOf("\n") + 1);
  if ((lastLine.match(/\*\*/g)?.length ?? 0) % 2 === 0) return tidy;
  return lastLine.endsWith("**") ? tidy.slice(0, -2) : `${tidy}**`;
}

export function parseAnswer(text: string, writing = false): Block[] {
  const blocks: Block[] = [];
  let lines: string[] = [];
  const endParagraph = () => {
    if (lines.length) blocks.push({ type: "p", parts: inline(lines.join("\n")) });
    lines = [];
  };
  for (const raw of (writing ? tidyEnd(text) : text).split("\n")) {
    const table = TABLE.exec(raw)?.[1];
    if (table) {
      endParagraph();
      blocks.push({ type: "table", id: table.toLowerCase() });
      continue;
    }
    const line = raw.replace(/\[\[table:[\w-]+\]\]/g, "").trimEnd();
    if (!line.trim()) endParagraph();
    else if (BULLET.test(line)) {
      endParagraph();
      const item = inline(line.replace(BULLET, ""));
      const last = blocks.at(-1);
      if (last?.type === "ul") last.items.push(item);
      else blocks.push({ type: "ul", items: [item] });
    } else if (HEADING.test(line)) {
      endParagraph();
      blocks.push({ type: "p", parts: [{ type: "bold", parts: inline(line.replace(HEADING, "").replaceAll("**", "")) }] });
    } else lines.push(line);
  }
  endParagraph();
  return blocks;
}

const words = (parts: Inline[]): string => parts.map((p) => (p.type === "bold" ? words(p.parts) : p.text)).join("");

/** The answer as plain words, for screen readers (read out once, when it's finished); a table as its name and size. */
export const plainAnswer = (text: string, tables: { id: string; title: string; rows: unknown[] }[] = []): string =>
  parseAnswer(text)
    .flatMap((b) => {
      if (b.type === "p") return [words(b.parts)];
      if (b.type === "ul") return b.items.map(words);
      return tables.filter((t) => t.id === b.id).map((t) => `Table: ${t.title}, ${t.rows.length} ${t.rows.length === 1 ? "row" : "rows"}.`);
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
