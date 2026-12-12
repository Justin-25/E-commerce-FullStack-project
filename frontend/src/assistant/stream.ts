import type { components } from "@/api/schema";

// The answer arrives as server-sent events (POST /ai/conversations/{id}/messages): "event: text" + "data: {…}" + a blank
// line, in pieces that can be cut anywhere. Unit-tested in stream.test.ts.

export type AiCards = components["schemas"]["AiCards"];

export type ChatEvent =
  | { type: "status"; text: string }
  | { type: "text"; delta: string }
  | { type: "discard" }
  | ({ type: "cards" } & AiCards)
  | { type: "done"; messageId: string; suggestions: string[]; questionsLeftToday: number; questionsLeftInChat: number }
  | { type: "error"; message: string };

const TYPES = new Set<string>(["status", "text", "discard", "cards", "done", "error"] satisfies ChatEvent["type"][]);

function parseEvent(block: string): ChatEvent[] {
  let type = "";
  let data = "";
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith("event:")) type = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trimStart();
  }
  // Something this version doesn't know (or a proxy's keep-alive comment) is skipped, not an error.
  if (!TYPES.has(type)) return [];
  try {
    return [{ ...(JSON.parse(data || "{}") as object), type } as ChatEvent];
  } catch {
    return [];
  }
}

/** Takes the text as it arrives and returns the events that are complete so far. */
export function eventParser(): (chunk: string) => ChatEvent[] {
  let waiting = "";
  return (chunk) => {
    const blocks = (waiting + chunk).split(/\r?\n\r?\n/);
    waiting = blocks.pop() ?? "";
    return blocks.flatMap(parseEvent);
  };
}

export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parse = eventParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield* parse(decoder.decode(value, { stream: true }));
    }
  } finally {
    // Nobody reads on (stopped, or finished): let the connection go.
    void reader.cancel().catch(() => undefined);
  }
}
