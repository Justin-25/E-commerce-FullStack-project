import type { EmailMessage, EmailSender } from "./email.js";
import type { Logger } from "./logger.js";

const ENDPOINT = "https://api.brevo.com/v3/smtp/email";
/** A reserved domain can never receive mail (RFC 2606 / 6761): the demo accounts use example.com. */
const RESERVED = /(^|\.)(example(\.(com|net|org))?|test|invalid|localhost)$/;

export function isUndeliverable(address: string): boolean {
  const domain = address.slice(address.lastIndexOf("@") + 1).toLowerCase();
  return RESERVED.test(domain);
}

/** The plain text as simple HTML (escaped, line breaks kept): some inboxes show only the HTML part. */
export function textToHtml(text: string): string {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;white-space:pre-wrap">${escaped}</div>`;
}

/** The provider refused or didn't answer. The message says how, never what the email said. */
export class EmailNotSentError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = "EmailNotSentError";
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends email through Brevo's transactional email API (milestone 9). Over HTTPS, not SMTP: Render's free tier
 * blocks outbound SMTP ports. Busy or failing answers (429, 5xx, a network error or a 10-second timeout) are tried
 * twice more after a short wait; a refusal (a bad address, a wrong key) isn't. Nothing is sent to reserved
 * addresses (the demo accounts' example.com), so bounces never hurt the sender's reputation. Logs say which kind
 * of email and what happened, never the text (it may hold a sign-in code) or the API key.
 */
export class BrevoEmail implements EmailSender {
  constructor(
    private readonly deps: {
      apiKey: string;
      from: { email: string; name: string };
      logger?: Logger;
      fetch?: typeof fetch;
      timeoutMs?: number;
      /** Waits before the 2nd and 3rd try (tests use 0). */
      retryDelaysMs?: number[];
    }
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const { logger } = this.deps;
    if (isUndeliverable(message.to)) {
      logger?.info({ email: { kind: message.kind } }, "email not sent: the address can't receive mail (a demo account)");
      return;
    }
    const body = JSON.stringify({
      sender: this.deps.from,
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
      htmlContent: textToHtml(message.text),
      ...(message.headers && Object.keys(message.headers).length ? { headers: message.headers } : {})
    });
    const delays = this.deps.retryDelaysMs ?? [1_000, 4_000];
    const call = this.deps.fetch ?? fetch;
    let last: EmailNotSentError | null = null;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      if (attempt > 0) await sleep(delays[attempt - 1] ?? 0);
      let res: Response;
      try {
        res = await call(ENDPOINT, {
          method: "POST",
          headers: { "api-key": this.deps.apiKey, "content-type": "application/json", accept: "application/json" },
          body,
          signal: AbortSignal.timeout(this.deps.timeoutMs ?? 10_000)
        });
      } catch (err) {
        const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        last = new EmailNotSentError(timedOut ? "Brevo didn't answer in time" : "Brevo couldn't be reached");
        continue;
      }
      if (res.ok) {
        logger?.info({ email: { kind: message.kind, status: res.status, attempt: attempt + 1 } }, "email sent");
        return;
      }
      // Brevo explains a refusal with a short code ("unauthorized", "invalid_parameter"); only that is kept.
      const code = await res
        .json()
        .then((j: unknown) => (j && typeof j === "object" && typeof (j as { code?: unknown }).code === "string" ? ((j as { code: string }).code.slice(0, 40)) : null))
        .catch(() => null);
      last = new EmailNotSentError(`Brevo refused the email (HTTP ${res.status}${code ? `, ${code}` : ""})`, res.status);
      if (res.status !== 429 && res.status < 500) break; // a refusal: trying again won't help
    }
    throw last ?? new EmailNotSentError("Brevo refused the email");
  }
}
