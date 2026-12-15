// Prints a PBKDF2 hash for ADMIN_PASSWORD_HASH. Usage: `pnpm admin:hash` (prompts without echo)
// or `printf '%s' "$PASSWORD" | pnpm --silent admin:hash`.
import { stderr, stdin, stdout } from "node:process";
import { hashPassword } from "../src/lib/server/auth/password.ts";

const MIN_LENGTH = 12;

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let value = "";
    const finish = (result: string | null) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      stderr.write("\n");
      if (result === null) reject(new Error("cancelled"));
      else resolve(result);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") return finish(value);
        if (ch === "\u0003") return finish(null);
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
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
    password = await readHidden("Admin password: ");
    const again = await readHidden("Repeat password: ");
    if (again !== password) throw new Error("Passwords do not match.");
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
