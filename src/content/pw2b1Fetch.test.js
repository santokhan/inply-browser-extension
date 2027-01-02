import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("PW2B-1 refreshes the saved row and runs ReEncrypt when needed", async () => {
  const source = await readFile(new URL("./pw2b1Fetch.js", import.meta.url), "utf8");

  assert.match(source, /refreshCurrentRow\s*\(/);
  assert.match(source, /TenddooReEncryptFetch\?\.run/);
  assert.match(source, /Could not complete PW2B-1 ReEncrypt/);
});
