import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

test("the default drill run stops before any Docker work when node is unavailable", () => {
  const dir = mkdtempSync(join(tmpdir(), "drill-path-"));
  try {
    const marker = join(dir, "docker-ran");
    const fake = join(dir, "docker");
    writeFileSync(fake, `#!/bin/sh\ntouch '${marker}'\n`);
    chmodSync(fake, 0o755);
    const result = spawnSync("/bin/bash", ["scripts/restore-drill.sh"], {
      encoding: "utf8",
      cwd: process.cwd(),
      env: { PATH: `${dir}:/usr/bin:/bin` },
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(
      "restore-drill: generating a pulled snapshot needs Node 24 and dev dependencies (pnpm install); or pass --snapshot <abs-dir>",
    );
    expect(existsSync(marker)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
