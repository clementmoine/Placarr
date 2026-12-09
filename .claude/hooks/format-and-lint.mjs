#!/usr/bin/env node
/**
 * PostToolUse (Edit | Write | MultiEdit) : Prettier sur le seul fichier modifié
 * (code, Markdown, JSON, CSS), puis ESLint s'il s'agit de code. Les erreurs ESLint reviennent à Claude (code 2) pour qu'il
 * corrige tout de suite, au lieu de les découvrir au `pnpm lint` final.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
const filePath = input.tool_input?.file_path ?? input.tool_response?.filePath;
const isCode = /\.(ts|tsx|mts|mjs|cjs)$/.test(filePath ?? "");
const isFormatted = isCode || /\.(md|json|css)$/.test(filePath ?? "");
if (!filePath || !isFormatted) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const abs = resolve(root, filePath);
const rel = relative(root, abs);
if (rel.startsWith("..") || rel.startsWith("node_modules/")) process.exit(0);

const bin = (name) => join(root, "node_modules", ".bin", name);
const run = (name, args) =>
  spawnSync(bin(name), args, { cwd: root, encoding: "utf8" });

run("prettier", ["--write", "--ignore-unknown", "--log-level", "warn", abs]);

if (!isCode) process.exit(0);
const lint = run("eslint", ["--no-warn-ignored", "--quiet", abs]);
if (lint.status === 1) {
  process.stderr.write(
    `ESLint signale des erreurs dans ${rel} (Prettier déjà appliqué) :\n${lint.stdout}${lint.stderr}`,
  );
  process.exit(2);
}
