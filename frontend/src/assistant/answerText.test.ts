import { describe, expect, it } from "vitest";
import { parseAnswer, plainAnswer } from "./answerText";

const text = (t: string) => ({ type: "text", text: t });
const link = (t: string, to: string) => ({ type: "link", text: t, to });

describe("an answer's text", () => {
  it("has paragraphs, bullets, bold and links", () => {
    expect(parseAnswer("Try the **AuraSound Pro**:\n- [AuraSound](/products/a1): quiet\n* [Order #VD-21458](/orders/VD-21458)\n\nBoth ship free.\nToday.")).toEqual([
      { type: "p", parts: [text("Try the "), { type: "bold", parts: [text("AuraSound Pro")] }, text(":")] },
      { type: "ul", items: [[link("AuraSound", "/products/a1"), text(": quiet")], [link("Order #VD-21458", "/orders/VD-21458")]] },
      { type: "p", parts: [text("Both ship free.\nToday.")] }
    ]);
  });

  it("keeps bold and links inside each other", () => {
    expect(parseAnswer("**[Aura](/products/a1)** and [**Pulse**](/products/b2)")).toEqual([
      { type: "p", parts: [{ type: "bold", parts: [link("Aura", "/products/a1")] }, text(" and "), link("Pulse", "/products/b2")] }
    ]);
  });

  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "mailto:a@b.c", ""])("never links to another site (%s)", (to) => {
    expect(parseAnswer(`See [this page](${to}) now`)).toEqual([{ type: "p", parts: [text("See "), text("this page"), text(" now")] }]);
  });

  it("HTML is only text", () => {
    expect(parseAnswer("<img src=x onerror=alert(1)>")).toEqual([{ type: "p", parts: [text("<img src=x onerror=alert(1)>")] }]);
  });

  it("marks where a table goes, and never shows the marker itself", () => {
    expect(parseAnswer("Running low:\n[[table:T7-1]]\nRestock soon. [[table:t9-9]]")).toEqual([
      { type: "p", parts: [text("Running low:")] },
      { type: "table", id: "t7-1" },
      { type: "p", parts: [text("Restock soon.")] }
    ]);
  });

  it("a heading becomes a bold line", () => {
    expect(parseAnswer("## **Top pick**")).toEqual([{ type: "p", parts: [{ type: "bold", parts: [text("Top pick")] }] }]);
  });

  it("while it's written, half a link, bold word or marker never shows its signs", () => {
    const shown = (t: string) => JSON.stringify(parseAnswer(t, true));
    const whole = "Try **[Aura Pro](/products/a1)** now\n[[table:t1-1]]";
    for (let i = 1; i <= whole.length; i++) expect(shown(whole.slice(0, i))).not.toMatch(/\*|\]\(|\[\[|\/products\/a?"/);
    expect(parseAnswer("The **Aura", true)).toEqual([{ type: "p", parts: [text("The "), { type: "bold", parts: [text("Aura")] }] }]);
  });

  it("is read out as plain words", () => {
    expect(plainAnswer("Try **[Aura](/products/a1)**:\n- one\n- two\n[[table:t1-1]]")).toBe("Try Aura: one two");
    // A table as its name and size; one that isn't in the answer's data, or isn't named, is left out.
    const tables = [
      { id: "t1-1", title: "Running low", rows: [1, 2] },
      { id: "t1-2", title: "Best sellers", rows: [1] }
    ];
    expect(plainAnswer("Look:\n[[table:t1-1]]\n[[table:t9-9]]\nRestock soon.", tables)).toBe("Look: Table: Running low, 2 rows. Restock soon.");
    expect(plainAnswer("[[table:T1-2]]", tables)).toBe("Table: Best sellers, 1 row.");
  });
});
