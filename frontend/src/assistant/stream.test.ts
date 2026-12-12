import { describe, expect, it } from "vitest";
import { eventParser, readEvents, type ChatEvent } from "./stream";

const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

describe("the answer's stream", () => {
  it("gives whole events, wherever the pieces are cut", () => {
    const all = event("status", { text: "Searching products…" }) + event("text", { delta: "Line one\n\nline two" }) + event("discard", {});
    const expected = [{ type: "status", text: "Searching products…" }, { type: "text", delta: "Line one\n\nline two" }, { type: "discard" }];
    expect(eventParser()(all)).toEqual(expected);
    for (let size = 1; size < 12; size++) {
      const parse = eventParser();
      const got: ChatEvent[] = [];
      for (let i = 0; i < all.length; i += size) got.push(...parse(all.slice(i, i + size)));
      expect(got).toEqual(expected);
    }
  });

  it("skips what it doesn't know: keep-alive comments, new event types, broken data", () => {
    expect(eventParser()(`: ping\n\n${event("later", { a: 1 })}event: text\ndata: {oops\n\n${event("text", { delta: "ok" })}`)).toEqual([{ type: "text", delta: "ok" }]);
  });

  it("the data can't change an event's type", () => {
    expect(eventParser()(event("text", { type: "done", delta: "x" }))).toEqual([{ type: "text", delta: "x" }]);
  });

  it("reads bytes, also when a letter's bytes are cut in two", async () => {
    const bytes = new TextEncoder().encode(event("text", { delta: "₱7,499 · Beyoncé" }));
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      }
    });
    const got: ChatEvent[] = [];
    for await (const e of readEvents(body)) got.push(e);
    expect(got).toEqual([{ type: "text", delta: "₱7,499 · Beyoncé" }]);
  });
});
