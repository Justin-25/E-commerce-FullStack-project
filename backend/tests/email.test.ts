import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { BrevoEmail, EmailNotSentError, isUndeliverable, textToHtml } from "../src/lib/brevo.js";
import { createEmailSender, DevOutbox, type EmailMessage } from "../src/lib/email.js";

const KEY = "xkeysib-0123456789abcdef0123456789abcdef-TESTKEY";
const FROM = { email: "vendora.ph.demo@gmail.com", name: "Vendora" };
const CODE = "482913";
const message: EmailMessage = { to: "maria.santos@gmail.com", subject: "Your Vendora code", text: `Your code is ${CODE}.\nIt expires in 10 minutes. <b>not bold</b>`, kind: "verify-email" };

/** A stand-in for Brevo: answers with the scripted responses in order and keeps every request. */
function fakeBrevo(...answers: (Response | Error | ((init: RequestInit) => Promise<Response>))[]) {
  const calls: { url: string; init: RequestInit; body: Record<string, unknown> }[] = [];
  const fetch = (async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), init, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const next = answers.shift();
    if (!next) throw new Error("no answer scripted");
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next(init) : next;
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Captures the log lines a sender writes. */
function capture() {
  const lines: string[] = [];
  const logger = pino({ level: "debug" }, { write: (l: string) => void lines.push(l) });
  return { logger, text: () => lines.join("\n") };
}

describe("Brevo email", () => {
  it("sends one email over Brevo's API: the sender, the address, the text and a plain HTML copy, and any extra headers", async () => {
    const brevo = fakeBrevo(json(201, { messageId: "<abc@smtp-relay.mailin.fr>" }));
    const log = capture();
    await new BrevoEmail({ apiKey: KEY, from: FROM, fetch: brevo.fetch, logger: log.logger }).send({ ...message, headers: { "List-Unsubscribe": "<https://vendora.example/u/1>" } });
    expect(brevo.calls).toHaveLength(1);
    const [call] = brevo.calls;
    expect(call!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(call!.init.method).toBe("POST");
    expect(call!.init.headers).toMatchObject({ "api-key": KEY, "content-type": "application/json", accept: "application/json" });
    expect(call!.init.signal).toBeInstanceOf(AbortSignal);
    expect(call!.body).toEqual({
      sender: FROM,
      to: [{ email: "maria.santos@gmail.com" }],
      subject: "Your Vendora code",
      textContent: message.text,
      htmlContent: textToHtml(message.text),
      headers: { "List-Unsubscribe": "<https://vendora.example/u/1>" }
    });
    expect(String(call!.body.htmlContent)).toContain("&lt;b&gt;not bold&lt;/b&gt;"); // escaped, never HTML from the text
    // The log says which kind and that it went, never the code, the text or the key.
    expect(log.text()).toContain('"kind":"verify-email"');
    expect(log.text()).toContain("email sent");
    for (const secret of [CODE, KEY, "expires in 10 minutes"]) expect(log.text()).not.toContain(secret);
  });

  it("never sends to addresses that can't receive mail (the demo accounts use example.com)", async () => {
    for (const address of ["store@example.com", "a@example.org", "b@shop.example", "c@x.test", "d@nowhere.invalid", "e@localhost"]) expect(isUndeliverable(address), address).toBe(true);
    for (const address of ["maria@gmail.com", "x@examples.com", "y@contest.ph", "z@example.com.ph"]) expect(isUndeliverable(address), address).toBe(false);
    const brevo = fakeBrevo();
    await new BrevoEmail({ apiKey: KEY, from: FROM, fetch: brevo.fetch }).send({ ...message, to: "store@example.com" });
    expect(brevo.calls).toHaveLength(0);
  });

  it("tries a busy or failing Brevo twice more, then gives up with how it failed (never what the email said)", async () => {
    const brevo = fakeBrevo(json(429, { code: "too_many_requests" }), json(502, {}), json(201, {}));
    await new BrevoEmail({ apiKey: KEY, from: FROM, fetch: brevo.fetch, retryDelaysMs: [0, 0] }).send(message);
    expect(brevo.calls).toHaveLength(3);

    const down = fakeBrevo(new TypeError("fetch failed"), json(503, {}), json(500, { code: "internal_error" }));
    const err = await new BrevoEmail({ apiKey: KEY, from: FROM, fetch: down.fetch, retryDelaysMs: [0, 0] }).send(message).catch((e: unknown) => e);
    expect(down.calls).toHaveLength(3);
    expect(err).toBeInstanceOf(EmailNotSentError);
    expect(String(err)).toBe("EmailNotSentError: Brevo refused the email (HTTP 500, internal_error)");
    for (const secret of [CODE, KEY, message.to]) expect(String(err)).not.toContain(secret);
  });

  it("doesn't try again when Brevo refuses (a wrong key, a bad address), and gives up on a Brevo that doesn't answer in time", async () => {
    const refused = fakeBrevo(json(401, { code: "unauthorized", message: `Key not found: ${KEY}` }));
    const err = await new BrevoEmail({ apiKey: KEY, from: FROM, fetch: refused.fetch, retryDelaysMs: [0, 0] }).send(message).catch((e: unknown) => e);
    expect(refused.calls).toHaveLength(1);
    expect(err).toMatchObject({ name: "EmailNotSentError", status: 401, message: "Brevo refused the email (HTTP 401, unauthorized)" }); // Brevo's own message (which echoes the key) isn't kept

    const slow = (init: RequestInit) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    const stuck = fakeBrevo(slow, slow, slow);
    const timeout = await new BrevoEmail({ apiKey: KEY, from: FROM, fetch: stuck.fetch, timeoutMs: 20, retryDelaysMs: [0, 0] }).send(message).catch((e: unknown) => e);
    expect(stuck.calls).toHaveLength(3);
    expect(timeout).toMatchObject({ message: "Brevo didn't answer in time" });
  });

  it("the configured provider: Brevo when set up, the dev outbox otherwise", () => {
    expect(createEmailSender({ EMAIL_PROVIDER: "brevo", BREVO_API_KEY: KEY, EMAIL_FROM: FROM.email, EMAIL_FROM_NAME: "Vendora" })).toBeInstanceOf(BrevoEmail);
    expect(createEmailSender({ EMAIL_PROVIDER: "outbox", BREVO_API_KEY: undefined, EMAIL_FROM: undefined, EMAIL_FROM_NAME: "Vendora" })).toBeInstanceOf(DevOutbox);
  });
});
