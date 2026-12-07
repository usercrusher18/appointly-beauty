import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Next.js request interception uses the proxy convention", () => {
  const proxyPath = "src/proxy.ts";
  assert.ok(fs.existsSync(proxyPath), "src/proxy.ts must exist");
  assert.equal(
    fs.existsSync("src/middleware.ts"),
    false,
    "deprecated src/middleware.ts must not return"
  );

  const source = fs.readFileSync(proxyPath, "utf8");
  assert.match(source, /export async function proxy\(/);
  assert.match(source, /matcher: \["\/dashboard\/:path\*", "\/onboarding\/:path\*", "\/staff-portal\/:path\*"\]/);
  assert.match(source, /AUTH_SERVICE_UNAVAILABLE/);
});
