export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

/** `send` resolves when the provider accepted the message and throws otherwise. */
export interface Mailer {
  send(m: MailMessage): Promise<void>;
}

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const MAIL_TIMEOUT_MS = 10_000;

export function resendMailer(
  apiKey: string,
  from: string,
  fetchImpl: typeof fetch = fetch,
): Mailer {
  return {
    async send(m) {
      const response = await fetchImpl(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [m.to],
          subject: m.subject,
          text: m.text,
          ...(m.replyTo ? { reply_to: m.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`Resend responded ${response.status}${await resendReason(response)}`);
      }
    },
  };
}

/** Resend error bodies look like {"statusCode":422,"name":"validation_error","message":"…"}. */
async function resendReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    return typeof body.message === "string" ? `: ${body.message.slice(0, 120)}` : "";
  } catch {
    return "";
  }
}

/** Used when Resend is not configured: logs who and what, never the body. */
export function consoleMailer(): Mailer {
  return {
    async send(m) {
      console.info(`mail to ${m.to}: ${m.subject}`);
    },
  };
}
