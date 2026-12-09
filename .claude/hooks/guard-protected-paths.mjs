#!/usr/bin/env node
/**
 * PreToolUse (Edit | Write | MultiEdit) : refuse l'écriture des fichiers qu'on
 * ne modifie jamais à la main. Le message dit à Claude quoi faire à la place.
 */
import { readFileSync } from "node:fs";
import { basename, relative, resolve } from "node:path";

const RULES = [
  {
    test: (rel) => rel.startsWith("src/generated/"),
    reason:
      "Client Prisma généré : ne jamais l'éditer. Modifie prisma/schema.prisma puis lance `pnpm prisma generate` (skill db-ops).",
  },
  {
    test: (rel) => rel.endsWith(".generated.ts"),
    reason:
      "Fichier généré : son en-tête nomme le générateur. Corrige le générateur et relance-le, au lieu d'éditer la sortie.",
  },
  {
    test: (rel) => rel === "data" || rel.startsWith("data/"),
    reason:
      "data/ est re-dérivable (~120 Go, gitignoré) : on le régénère par une Sync ou un script, jamais à la main (skill catalogue-sync).",
  },
  {
    test: (rel) =>
      /^\.env(\..+)?$/.test(basename(rel)) && basename(rel) !== ".env.example",
    reason:
      "Fichier de secrets local : c'est à l'utilisateur de le modifier. Décris-lui la clé à ajouter ; .env.example, lui, peut être modifié.",
  },
];

const input = JSON.parse(readFileSync(0, "utf8"));
const filePath = input.tool_input?.file_path;
if (!filePath) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const rel = relative(root, resolve(root, filePath));
if (rel.startsWith("..")) process.exit(0);

const rule = RULES.find((candidate) => candidate.test(rel));
if (!rule) process.exit(0);

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: `${rel} — ${rule.reason}`,
    },
  }),
);
