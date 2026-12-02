import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const repositoryRoot = process.cwd();
const documentationFiles = [
  "README.md",
  ".github/copilot-instructions.md",
  ".github/copilot-instructions/00-architecture-overview.md",
  ".github/copilot-instructions/04-authentication.md",
  ".github/copilot-instructions/META-COGNITIVE-SYSTEM.md",
  ".agents/skills/meta-cognitive-architect/README.md",
];

const staleGateClaims = [
  /\bproxy\.ts\b.{0,100}\b(?:broken|never runs|does not run|doesn't run)\b/i,
  /\b(?:middleware|proxy)\b.{0,80}\b(?:does not run|doesn't run|never runs|is dead code)\b/i,
  /rename\s+[`'\"]?proxy\.ts[`'\"]?\s*(?:→|->|to)\s*[`'\"]?middleware\.ts/i,
  /middleware\.ts.{0,80}\b(?:must|should)\s+be\s+(?:at|in)\s+(?:the\s+)?root/i,
  /(?:check|use)\s+middleware\.ts\s+(?:route access logic|for route-level protection)/i,
  /all route protection through\s+[`'\"]?middleware\.ts/i,
  /enforce via middleware\.ts/i,
  /middleware\.ts route access control/i,
];

test("repository guidance describes the Next.js 16 proxy gate accurately", () => {
  const staleMatches: string[] = [];

  for (const relativePath of documentationFiles) {
    const contents = readFileSync(join(repositoryRoot, relativePath), "utf8");
    for (const [lineNumber, line] of contents.split("\n").entries()) {
      if (staleGateClaims.some((pattern) => pattern.test(line))) {
        staleMatches.push(`${relativePath}:${lineNumber + 1}: ${line.trim()}`);
      }
    }
  }

  assert.deepEqual(
    staleMatches,
    [],
    `Update stale Next.js request-gate guidance:\n${staleMatches.join("\n")}`,
  );

  const readme = readFileSync(join(repositoryRoot, "README.md"), "utf8");
  assert.match(readme, /root `proxy\.ts`/);
  assert.match(readme, /`lib\/supabase\/middleware\.ts`/);

  const copilotGuide = readFileSync(
    join(repositoryRoot, ".github/copilot-instructions.md"),
    "utf8",
  );
  assert.match(copilotGuide, /root `proxy\.ts`/);
  assert.match(copilotGuide, /`lib\/supabase\/middleware\.ts`/);
});

test("auth guide examples use valid role syntax and declared server data", () => {
  const authGuide = readFileSync(
    join(repositoryRoot, ".github/copilot-instructions/04-authentication.md"),
    "utf8",
  );
  assert.match(authGuide, /export type UserRole = 'user' \| 'owner' \| 'agent' \| 'admin'/);
  assert.match(authGuide, /'\/search': \['user', 'owner', 'agent', 'admin', null\]/);
  assert.doesNotMatch(authGuide, /'admin'owner/);

  const serverComponentExample = authGuide
    .split("### Server Component Pattern")[1]
    ?.split("### Route Handler Authentication")[0];
  assert.ok(serverComponentExample, "server component example should be present");
  assert.doesNotMatch(serverComponentExample, /profile\.full_name/);
});
