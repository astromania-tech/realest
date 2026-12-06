import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("agent properties are restricted to the authenticated agent", () => {
  const page = readFileSync(
    "app/(dashboard)/agent/properties/page.tsx",
    "utf8",
  );

  assert.match(page, /userRow\.role !== "agent"/);
  assert.match(page, /profile_id: user\.id/);
  assert.match(page, /agent_id: agentRow\.id/);
});

test("agent properties query selects only approved listing fields", () => {
  const page = readFileSync(
    "app/(dashboard)/agent/properties/page.tsx",
    "utf8",
  );

  assert.match(page, /prisma\.properties\.findMany/);
  assert.match(page, /id:\s*true/);
  assert.match(page, /title:\s*true/);
  assert.match(page, /status:\s*true/);
  assert.match(page, /price:\s*true/);
  assert.match(page, /price_frequency:\s*true/);
  assert.match(page, /created_at:\s*true/);

  assert.doesNotMatch(page, /document_url:\s*true/);
  assert.doesNotMatch(page, /owner_email:\s*true/);
  assert.doesNotMatch(page, /owner_phone:\s*true/);
});

test("agent listing UI receives mapped properties, not raw database records", () => {
  const page = readFileSync(
    "app/(dashboard)/agent/properties/page.tsx",
    "utf8",
  );

  assert.match(page, /const mappedProperties:\s*PropertyListItem\[\]/);
  assert.match(page, /properties\.map\(/);
  assert.match(page, /<PropertiesList properties=\{mappedProperties\}/);
});
