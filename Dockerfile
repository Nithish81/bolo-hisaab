FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_FILE=/app/data/db.json

# No npm dependencies — nothing to install, nothing that can fail.
COPY package.json ./
COPY server ./server
COPY public ./public

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server/index.js"]
