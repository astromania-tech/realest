import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import * as ts from "typescript";

const SECRET_NAME = "SUPABASE_SERVICE_ROLE_KEY";
// App and component client entrypoints import shared modules from lib.
const CLIENT_DIRECTORIES = ["app", "components"];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const DECLARATION_FILE_PATTERN = /\.d\.(?:ts|mts|cts)$/;

function scriptKindFor(filePath: string): ts.ScriptKind {
  switch (path.extname(filePath)) {
    case ".tsx":
      return ts.ScriptKind.TSX;
    case ".jsx":
      return ts.ScriptKind.JSX;
    case ".js":
    case ".mjs":
    case ".cjs":
      return ts.ScriptKind.JS;
    default:
      return ts.ScriptKind.TS;
  }
}

function isRuntimeSourceFile(fileName: string): boolean {
  return (
    !DECLARATION_FILE_PATTERN.test(fileName) &&
    SOURCE_EXTENSIONS.some((extension) => fileName.endsWith(extension))
  );
}

function sourceFilesUnder(directory: string): string[] {
  if (!existsSync(directory)) return [];

  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFilesUnder(entryPath));
    } else if (entry.isFile() && isRuntimeSourceFile(entry.name)) {
      files.push(entryPath);
    }
  }
  return files;
}

function isClientModule(filePath: string): boolean {
  const source = readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(filePath),
  );
  const firstStatement = sourceFile.statements[0];
  return Boolean(
    firstStatement &&
      ts.isExpressionStatement(firstStatement) &&
      ts.isStringLiteral(firstStatement.expression) &&
      firstStatement.expression.text === "use client",
  );
}

function isRuntimeImport(clause: ts.ImportClause | undefined): boolean {
  if (!clause) return true;
  if (clause.isTypeOnly) return false;
  if (clause.name) return true;
  if (!clause.namedBindings) return false;
  if (ts.isNamespaceImport(clause.namedBindings)) return true;
  return clause.namedBindings.elements.some((element) => !element.isTypeOnly);
}

function isRuntimeExport(declaration: ts.ExportDeclaration): boolean {
  if (declaration.isTypeOnly) return false;
  if (!declaration.exportClause) return true;
  if (ts.isNamespaceExport(declaration.exportClause)) return true;
  return declaration.exportClause.elements.some((element) => !element.isTypeOnly);
}

function localImportSpecifiers(sourceFile: ts.SourceFile): string[] {
  const specifiers: string[] = [];
  for (const statement of sourceFile.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      isRuntimeImport(statement.importClause) &&
      ts.isStringLiteralLike(statement.moduleSpecifier)
    ) {
      specifiers.push(statement.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(statement) &&
      isRuntimeExport(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteralLike(statement.moduleSpecifier)
    ) {
      specifiers.push(statement.moduleSpecifier.text);
    }
  }

  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      if (
        node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require")
      ) {
        specifiers.push(node.arguments[0].text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return specifiers;
}

function resolveLocalImport(rootDir: string, importer: string, specifier: string): string | null {
  let basePath: string;
  if (specifier.startsWith("@/")) {
    basePath = path.resolve(rootDir, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    basePath = path.resolve(path.dirname(importer), specifier);
  } else {
    return null;
  }

  const candidates = [basePath];
  for (const extension of SOURCE_EXTENSIONS) candidates.push(`${basePath}${extension}`);
  for (const extension of SOURCE_EXTENSIONS) candidates.push(path.join(basePath, `index${extension}`));

  for (const candidate of candidates) {
    const relative = path.relative(rootDir, candidate);
    if (
      !relative.startsWith("..") &&
      isRuntimeSourceFile(path.basename(candidate)) &&
      existsSync(candidate) &&
      statSync(candidate).isFile()
    ) {
      return candidate;
    }
  }
  return null;
}

function findClientBoundaryViolations(rootDir: string): string[] {
  const absoluteRoot = path.resolve(rootDir);
  const entrypoints = CLIENT_DIRECTORIES.flatMap((directory) =>
    sourceFilesUnder(path.join(absoluteRoot, directory)),
  ).filter(isClientModule);
  const violations = new Set<string>();

  for (const entrypoint of entrypoints) {
    const visited = new Set<string>();
    const pending = [entrypoint];
    while (pending.length > 0) {
      const current = pending.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);

      const source = readFileSync(current, "utf8");
      const relativePath = path.relative(absoluteRoot, current).split(path.sep).join("/");
      const sourceExtension = SOURCE_EXTENSIONS.find((extension) => relativePath.endsWith(extension));
      const normalizedPath = sourceExtension
        ? relativePath.slice(0, -sourceExtension.length)
        : relativePath;
      const clientPath = path.relative(absoluteRoot, entrypoint).split(path.sep).join("/");

      if (normalizedPath === "lib/supabase/service") {
        violations.add(`${clientPath} imports privileged module ${relativePath}`);
      }
      if (normalizedPath === "lib/waitlist-unsubscribe-token") {
        violations.add(`${clientPath} imports secret-signing module ${relativePath}`);
      }
      if (source.includes(SECRET_NAME)) {
        violations.add(`${clientPath} reaches ${relativePath}, which mentions ${SECRET_NAME}`);
      }

      const sourceFile = ts.createSourceFile(
        current,
        source,
        ts.ScriptTarget.Latest,
        true,
        scriptKindFor(current),
      );
      for (const specifier of localImportSpecifiers(sourceFile)) {
        const dependency = resolveLocalImport(absoluteRoot, current, specifier);
        if (dependency) pending.push(dependency);
      }
    }
  }

  return [...violations].sort();
}

function withTemporaryWorkspace(run: (rootDir: string) => void) {
  const rootDir = mkdtempSync(path.join(tmpdir(), "realest-client-boundary-"));
  try {
    run(rootDir);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
}

test("[RMVP-195] client modules do not reach service-role secrets", () => {
  assert.deepEqual(findClientBoundaryViolations(process.cwd()), []);
});

test("[RMVP-195] a scratch privileged import fails the gate, then passes when removed", () => {
  withTemporaryWorkspace((rootDir) => {
    const clientFile = path.join(rootDir, "app", "scratch-client.tsx");
    const privilegedFile = path.join(rootDir, "lib", "supabase", "service.ts");
    mkdirSync(path.dirname(clientFile), { recursive: true });
    mkdirSync(path.dirname(privilegedFile), { recursive: true });
    writeFileSync(clientFile, '"use client";\nimport "@/lib/supabase/service";\n');
    writeFileSync(privilegedFile, `export const key = process.env.${SECRET_NAME};\n`);

    assert.ok(findClientBoundaryViolations(rootDir).length > 0);

    writeFileSync(clientFile, '"use client";\nexport const safe = true;\n');
    assert.deepEqual(findClientBoundaryViolations(rootDir), []);
  });
});

test("[RMVP-195] JavaScript client entrypoints and dependencies are scanned", () => {
  withTemporaryWorkspace((rootDir) => {
    const clientFile = path.join(rootDir, "components", "scratch-client.jsx");
    const wrapperFile = path.join(rootDir, "lib", "bridge.mjs");
    const privilegedFile = path.join(rootDir, "lib", "supabase", "service.cjs");
    mkdirSync(path.dirname(clientFile), { recursive: true });
    mkdirSync(path.dirname(wrapperFile), { recursive: true });
    mkdirSync(path.dirname(privilegedFile), { recursive: true });
    writeFileSync(clientFile, '"use client";\nimport "../lib/bridge.mjs";\n');
    writeFileSync(wrapperFile, 'import "./supabase/service.cjs";\n');
    writeFileSync(privilegedFile, `module.exports = process.env.${SECRET_NAME};\n`);

    assert.ok(
      findClientBoundaryViolations(rootDir).some((violation) =>
        violation.includes("scratch-client.jsx reaches lib/supabase/service.cjs"),
      ),
    );
  });
});

test("[RMVP-195] declaration files are not treated as runtime client modules", () => {
  withTemporaryWorkspace((rootDir) => {
    const declarationFile = path.join(rootDir, "app", "scratch-client.d.ts");
    const privilegedFile = path.join(rootDir, "lib", "supabase", "service.ts");
    mkdirSync(path.dirname(declarationFile), { recursive: true });
    mkdirSync(path.dirname(privilegedFile), { recursive: true });
    writeFileSync(declarationFile, '"use client";\nimport "@/lib/supabase/service";\n');
    writeFileSync(privilegedFile, `export const key = process.env.${SECRET_NAME};\n`);

    assert.deepEqual(findClientBoundaryViolations(rootDir), []);
  });
});

test("[RMVP-195] an unreferenced client-marked library file is not a browser entrypoint", () => {
  withTemporaryWorkspace((rootDir) => {
    const libraryFile = path.join(rootDir, "lib", "scratch-client.ts");
    const privilegedFile = path.join(rootDir, "lib", "supabase", "service.ts");
    mkdirSync(path.dirname(libraryFile), { recursive: true });
    mkdirSync(path.dirname(privilegedFile), { recursive: true });
    writeFileSync(libraryFile, '"use client";\nimport "@/lib/supabase/service";\n');
    writeFileSync(privilegedFile, `export const key = process.env.${SECRET_NAME};\n`);

    assert.deepEqual(findClientBoundaryViolations(rootDir), []);
  });
});

test("[RMVP-195] shared library imports stay in the client dependency scan", () => {
  withTemporaryWorkspace((rootDir) => {
    const clientFile = path.join(rootDir, "components", "scratch-client.tsx");
    const sharedFile = path.join(rootDir, "lib", "shared-client.ts");
    const privilegedFile = path.join(rootDir, "lib", "supabase", "service.ts");
    mkdirSync(path.dirname(clientFile), { recursive: true });
    mkdirSync(path.dirname(sharedFile), { recursive: true });
    mkdirSync(path.dirname(privilegedFile), { recursive: true });
    writeFileSync(clientFile, '"use client";\nimport "@/lib/shared-client";\n');
    writeFileSync(sharedFile, '"use client";\nimport "@/lib/supabase/service";\n');
    writeFileSync(privilegedFile, `export const key = process.env.${SECRET_NAME};\n`);

    assert.ok(findClientBoundaryViolations(rootDir).length > 0);
  });
});

test("[RMVP-195] a client cannot reach the waitlist unsubscribe token helper", () => {
  withTemporaryWorkspace((rootDir) => {
    const clientFile = path.join(rootDir, "components", "scratch-client.tsx");
    const wrapperFile = path.join(rootDir, "lib", "waitlist-wrapper.ts");
    const tokenFile = path.join(rootDir, "lib", "waitlist-unsubscribe-token.ts");
    mkdirSync(path.dirname(clientFile), { recursive: true });
    mkdirSync(path.dirname(wrapperFile), { recursive: true });
    writeFileSync(clientFile, '"use client";\nimport "@/lib/waitlist-wrapper";\n');
    writeFileSync(wrapperFile, 'export * from "./waitlist-unsubscribe-token";\n');
    writeFileSync(tokenFile, "export function sign() { return 'signed'; }\n");

    assert.ok(
      findClientBoundaryViolations(rootDir).some((violation) =>
        violation.includes("waitlist-unsubscribe-token.ts"),
      ),
    );
  });
});
