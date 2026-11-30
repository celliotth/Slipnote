#!/bin/sh
set -eu
if [ "${SLIPNOTE_DB:-postgres}" = "sqlite" ]; then
  export DATABASE_URL="${DATABASE_URL:-file:/data/slipnote.db}"
  npx prisma generate --schema=prisma/schema.sqlite.prisma
  npx prisma db push --schema=prisma/schema.sqlite.prisma
else
  npx prisma migrate deploy
fi
exec node server.js