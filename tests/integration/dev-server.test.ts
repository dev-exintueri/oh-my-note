import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DevServer } from "../../src/main/dev-server";

describe("DevServer", () => {
  let server: DevServer | undefined;

  afterEach(() => {
    server?.stop();
    server = undefined;
  });

  it(
    "starts vite, waits for origin, then stops",
    async () => {
      server = new DevServer();
      const cwd = join(process.cwd(), "fixtures", "sample-frontend");
      const origin = "http://127.0.0.1:5179";

      await server.start(cwd, "npx vite --host 127.0.0.1 --port 5179", origin);
      expect(server.running).toBe(true);

      const res = await fetch(origin);
      expect(res.ok).toBe(true);

      server.stop();
      expect(server.running).toBe(false);
    },
    45_000
  );

  it("rejects when the process exits non-zero", async () => {
    server = new DevServer();
    const cwd = process.cwd();

    await expect(
      server.start(cwd, 'node -e "process.exit(1)"', "http://127.0.0.1:1")
    ).rejects.toThrow(/START_FAILED|ORIGIN_TIMEOUT/);

    expect(server.logs.length).toBeGreaterThan(0);
    expect(server.running).toBe(false);
  });
});
