#!/bin/sh

required_major=26
node_major() {
  "$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null
}

if [ "$(node_major node)" != "$required_major" ]; then
  if command -v brew >/dev/null 2>&1; then
    node_prefix=$(brew --prefix "node@$required_major" 2>/dev/null)
    if [ -n "$node_prefix" ] && [ "$(node_major "$node_prefix/bin/node")" = "$required_major" ]; then
      export PATH="$node_prefix/bin:$PATH"
    fi
  fi

  if [ "$(node_major node)" != "$required_major" ]; then
    printf 'Placarr requires Node.js %s.x. Select that version and run pnpm dev again.\n' "$required_major" >&2
    exit 1
  fi
fi

exec "$@"
