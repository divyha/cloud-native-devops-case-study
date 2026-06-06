FROM node:20-alpine AS dependencies

WORKDIR /opt/csv-processor

COPY package.json ./
RUN npm install --omit=dev \
    && npm cache clean --force \
    && mkdir -p /runtime/var/lib/csv-processor \
    && touch /runtime/var/lib/csv-processor/.keep

FROM gcr.io/distroless/nodejs20-debian12:nonroot AS runtime

ENV NODE_ENV=production \
    APP_DATA_DIR=/var/lib/csv-processor

WORKDIR /opt/csv-processor

COPY --from=dependencies --chown=nonroot:nonroot /opt/csv-processor/node_modules ./node_modules
COPY --from=dependencies --chown=nonroot:nonroot /runtime/var/lib/csv-processor /var/lib/csv-processor
COPY --chown=nonroot:nonroot src ./src

EXPOSE 8000
CMD ["src/server.js"]
