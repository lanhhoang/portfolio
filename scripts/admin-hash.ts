// Prints a PBKDF2 hash for ADMIN_PASSWORD_HASH. Usage: `pnpm admin:hash` (prompts without echo)
// or `printf '%s' "$PASSWORD" | pnpm --silent admin:hash`.
import { stderr, stdin, stdout } from "node:process";
import { hashPassword } from "../src/lib/server/auth/password.ts";

const MIN_LENGTH = 12;

/**
 * Reads hidden lines in raw mode. Typed or pasted input is split on Enter, so a pasted second
 * line answers the next prompt; arrow keys and other escape sequences are ignored.
 */
function hiddenReader(): { read(prompt: string): Promise<string>; close(): void } {
  const lines: string[] = [];
  let value = "";
  // "" outside a sequence, "esc" after ESC, "csi" inside ESC [ ..., "ss3" after ESC O.
  let seq: "" | "esc" | "csi" | "ss3" = "";
  let cancelled = false;
  let afterCr = false;
  let waiting: { resolve(line: string): void; reject(error: Error): void } | null = null;
  const flush = () => {
    if (!waiting) return;
    if (cancelled) waiting.reject(new Error("cancelled"));
    else if (lines.length > 0) waiting.resolve(lines.shift() as string);
    else return;
    waiting = null;
    stderr.write("\n");
  };
  const onData = (chunk: string) => {
    for (const ch of chunk) {
      if (seq === "esc") {
        seq = ch === "[" ? "csi" : ch === "O" ? "ss3" : "";
        continue;
      }
      if (seq === "ss3" || (seq === "csi" && ch >= "@" && ch <= "~")) {
        seq = "";
        continue;
      }
      if (seq === "csi") continue;
      const crlf = afterCr && ch === "\n";
      afterCr = ch === "\r";
      if (crlf) continue;
      if (ch === "\u001b") seq = "esc";
      else if (ch === "\r" || ch === "\n" || ch === "\u0004") {
        lines.push(value);
        value = "";
      } else if (ch === "\u0003") cancelled = true;
      else if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
      else if (ch >= " ") value += ch;
    }
    flush();
  };
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.on("data", onData);
  stdin.resume();
  return {
    read(prompt) {
      stderr.write(prompt);
      return new Promise((resolve, reject) => {
        waiting = { resolve, reject };
        flush();
      });
    },
    close() {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    },
  };
}

async function readPiped(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks)
    .toString("utf8")
    .replace(/\r?\n$/, "");
}

async function main(): Promise<void> {
  let password: string;
  if (stdin.isTTY) {
    const reader = hiddenReader();
    try {
      password = await reader.read("Admin password: ");
      const again = await reader.read("Repeat password: ");
      if (again !== password) throw new Error("Passwords do not match.");
    } finally {
      reader.close();
    }
  } else {
    password = await readPiped();
  }
  if (password.length < MIN_LENGTH) throw new Error(`Use at least ${MIN_LENGTH} characters.`);
  stdout.write(`${await hashPassword(password)}\n`);
}

main().catch((error: unknown) => {
  stderr.write(`admin:hash: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
