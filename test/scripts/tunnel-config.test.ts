import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

const FILE = "compose.tunnel.yaml";
const code = () =>
  readFileSync(FILE, "utf8")
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

test("tunnel composition cannot recreate the portfolio app", () => {
  const source = code();
  expect(source).toMatch(/profiles:\s*\["?fallback"?\]/);
  expect(source).toContain("network_mode: host");
  expect(source).toMatch(/^name: portfolio-fallback$/m);
  expect(source).not.toMatch(
    /container_name:|depends_on:|build:|ports:|env_file:|extends:|include:/,
  );
  // In a container cloudflared binds metrics to 0.0.0.0, which host networking puts on the LAN.
  expect(source).toMatch(/--metrics\s+127\.0\.0\.1:\d+\s/);
  expect(source).not.toContain("portfolio-data");
  expect(source).not.toContain("TUNNEL_TOKEN");
  // One service, and it is the tunnel.
  const services = source.slice(source.indexOf("\nservices:"));
  expect([...services.matchAll(/^ {2}([\w-]+):/gm)].map((m) => m[1])).toEqual(["tunnel"]);
});

test("the image is pinned by version and digest, and the secrets are read-only mounts", () => {
  const source = code();
  expect(source).toMatch(/image: cloudflare\/cloudflared:\d{4}\.\d+\.\d+@sha256:[0-9a-f]{64}$/m);
  for (const name of ["CF_TUNNEL_CONFIG", "CF_TUNNEL_CREDENTIALS_FILE"])
    expect(source).toMatch(new RegExp(`source: \\$\\{${name}:\\?[^}]+\\}`));
  expect(source.match(/type: bind/g)).toHaveLength(2);
  expect(source.match(/read_only: true/g)).toHaveLength(3); // both mounts and the root filesystem
  expect(source.match(/create_host_path: false/g)).toHaveLength(2);
});

// Rendering needs the Compose CLI (no daemon). CI has it; elsewhere its absence skips.
const hasCompose = spawnSync("docker", ["compose", "version"]).status === 0;
if (!hasCompose && process.env.CI) throw new Error("docker compose is missing in CI");

test.skipIf(!hasCompose)(
  "Compose renders only the tunnel, and only under its profile",
  () => {
    const dir = mkdtempSync(join(tmpdir(), "tunnel-"));
    try {
      for (const name of ["env", "config.yml", "credentials.json"])
        writeFileSync(join(dir, name), "");
      const render = (args: string[], env: Record<string, string>) =>
        spawnSync(
          "docker",
          [
            "compose",
            "--env-file",
            join(dir, "env"),
            "-p",
            "portfolio-fallback-test",
            "-f",
            FILE,
            ...args,
          ],
          { encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env } },
        );
      const paths = {
        CF_TUNNEL_CONFIG: join(dir, "config.yml"),
        CF_TUNNEL_CREDENTIALS_FILE: join(dir, "credentials.json"),
      };
      expect(render(["--profile", "fallback", "config", "--services"], paths).stdout).toBe(
        "tunnel\n",
      );
      expect(render(["config", "--services"], paths).stdout.trim()).toBe("");
      const full = render(["--profile", "fallback", "config", "--format", "json"], paths);
      const { services, volumes } = JSON.parse(full.stdout);
      expect(volumes).toBeUndefined();
      expect(services.tunnel).toMatchObject({ network_mode: "host", restart: "unless-stopped" });
      expect(services.tunnel.ports).toBeUndefined();
      expect(services.tunnel.volumes.map((v: { target: string }) => v.target)).toEqual([
        "/etc/cloudflared/config.yml",
        "/etc/cloudflared/credentials.json",
      ]);
      const missing = render(["--profile", "fallback", "config", "--services"], {});
      expect(missing.status).not.toBe(0);
      expect(missing.stderr).toContain("CF_TUNNEL_");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  30_000,
);
