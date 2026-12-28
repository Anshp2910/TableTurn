# Debian-based image (glibc) so better-sqlite3 can use its prebuilt binary.
FROM node:22-bookworm-slim

WORKDIR /usr/src/app

# OpenSSL is needed by the Prisma CLI (migrate deploy) at container start.
RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

# Install dependencies first for caching. The Prisma schema and config are
# copied before `npm install` because the postinstall hook runs
# `prisma generate`.
COPY package*.json ./
COPY prisma ./prisma
COPY prisma7.config.ts ./
RUN npm install

# Copy source code
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src

# Build TypeScript
RUN npm run build

# Expose the app port
EXPOSE 3000

# Apply pending database migrations, then start the API.
# For persistent storage, mount a volume at /data and set
# TABLETURN_DATABASE_URL=file:/data/tableturn.db.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && node dist/index.js"]
