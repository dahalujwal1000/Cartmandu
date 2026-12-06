# Build context: apps/web
# Development image: runs the Vite dev server, which proxies /api to the api service.
# A static production build (nginx) is added in Phase 6 with deployment docs.
FROM node:22-alpine

# Vite writes temp files next to vite.config.ts, so the non-root user must own /app.
RUN mkdir -p /app && chown node:node /app
WORKDIR /app
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY --chown=node:node . .

EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
