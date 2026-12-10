#!/bin/sh
# Serveur Next de dev sur une base de test, à côté du serveur normal.
#
# La base de test est une copie restaurée d'une sauvegarde :
#   pnpm db:restore latest placarr_test
# puis :
#   pnpm dev:testdb            (port 3001, base `placarr_test`)
#   PLACARR_TEST_DB=autre pnpm dev:testdb
#
# Même identifiants que `.env`, seul le nom de la base change ; la base vivante
# est refusée. Pas de workers : rien ne consomme la file de la copie. Sortie de
# build à part (`.next-testdb`), pour ne pas gêner le serveur de dev normal.
set -eu

TEST_DB="${PLACARR_TEST_DB:-placarr_test}"

DATABASE_URL=$(TEST_DB="$TEST_DB" node --env-file=.env -e '
const url = new URL(process.env.DATABASE_URL);
const live = url.pathname.replace(/^\//, "");
const target = process.env.TEST_DB;
if (!/^[a-z0-9_]+$/.test(target)) throw new Error(`nom de base invalide : ${target}`);
if (target === live) throw new Error(`refus : « ${target} » est la base vivante`);
url.pathname = `/${target}`;
process.stdout.write(url.toString());
')
export DATABASE_URL
export PLACARR_DIST_DIR=.next-testdb

printf '[dev:testdb] base %s, port 3001\n' "$TEST_DB"
exec sh scripts/with-dev-node.sh pnpm exec next dev --turbopack --port 3001
