import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

const repositoryRoot = process.cwd();
const scannerScript = path.join(repositoryRoot, "scripts/check-client-bundle.sh");

function runBundleScan(staticFileContent: string, envFileContent: string) {
  const rootDir = mkdtempSync(path.join(tmpdir(), "realest-client-bundle-"));
  try {
    const staticDir = path.join(rootDir, ".next/static");
    mkdirSync(staticDir, { recursive: true });
    writeFileSync(path.join(staticDir, "app.js"), staticFileContent);
    writeFileSync(path.join(rootDir, ".env"), envFileContent);

    const repoNodeModules = path.join(repositoryRoot, "node_modules");
    if (!existsSync(repoNodeModules)) throw new Error("Repository node_modules is missing");
    symlinkSync(repoNodeModules, path.join(rootDir, "node_modules"), "dir");

    const env = { ...process.env };
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    return spawnSync("bash", [scannerScript], {
      cwd: rootDir,
      encoding: "utf8",
      env,
    });
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
}

test("[RMVP-195] bundle scan loads the key from .env using the explicit CommonJS eval mode", () => {
  const result = runBundleScan("export const safe = true;", "SUPABASE_SERVICE_ROLE_KEY=synthetic-test-key\n");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /scan passed/);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /synthetic-test-key/);
});

test("[RMVP-195] bundle scan rejects a leaked key value without printing it", () => {
  const result = runBundleScan(
    "export const leaked = 'synthetic-test-key';",
    "SUPABASE_SERVICE_ROLE_KEY=synthetic-test-key\n",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /key value found/);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /synthetic-test-key/);
});
