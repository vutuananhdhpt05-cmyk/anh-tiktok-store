FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY backend ./backend
COPY src ./src
COPY scripts ./scripts
COPY assets ./assets
COPY account ./account
COPY admin ./admin
COPY server.mjs index.html styles.css storefront.css ./
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 STORE_DATA_DIR=/data BACKUP_DIR=/data/backups
EXPOSE 8080
CMD ["node", "scripts/start-production.mjs"]
