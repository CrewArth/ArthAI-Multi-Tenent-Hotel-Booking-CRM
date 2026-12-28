FROM node:22-bookworm-slim

WORKDIR /workspace/sa_backend

COPY sa_backend/package*.json ./
RUN npm ci --omit=dev

# Copy sa_backend + shared backend modules referenced by relative imports
COPY sa_backend/ ./
COPY backend/models/ /workspace/backend/models/
COPY backend/config/ /workspace/backend/config/
COPY backend/utils/ /workspace/backend/utils/

ENV NODE_ENV=production
EXPOSE 5005

CMD ["node", "server.js"]
