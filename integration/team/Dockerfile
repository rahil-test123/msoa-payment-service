FROM node:24.14.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 INFRA_HOST=0.0.0.0 DATA_DIR=/app/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force \
    && mkdir -p /app/data && chown node:node /app/data
COPY --chown=node:node backend/shared/ ./backend/shared/
COPY --chown=node:node backend/infrastructure/registration.mjs ./backend/infrastructure/registration.mjs
COPY --chown=node:node backend/security/ ./backend/security/
COPY --chown=node:node backend/communication/ ./backend/communication/
COPY --chown=node:node backend/seed/ ./backend/seed/
COPY --chown=node:node contracts/ ./contracts/
USER node
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=12 \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

FROM runtime AS auth
ENV PORT=8081
COPY --chown=node:node backend/services/auth/ ./backend/services/auth/
EXPOSE 8081
CMD ["node", "backend/services/auth/index.mjs"]

FROM runtime AS catalog
ENV PORT=8082
COPY --chown=node:node backend/services/catalog/ ./backend/services/catalog/
EXPOSE 8082
CMD ["node", "backend/services/catalog/index.mjs"]

FROM runtime AS inventory
ENV PORT=8083
COPY --chown=node:node backend/services/inventory/ ./backend/services/inventory/
EXPOSE 8083 50051
CMD ["node", "backend/services/inventory/index.mjs"]

FROM runtime AS orders
ENV PORT=8084
COPY --chown=node:node backend/services/orders/ ./backend/services/orders/
EXPOSE 8084
CMD ["node", "backend/services/orders/index.mjs"]

FROM runtime AS shipping
ENV PORT=8086
COPY --chown=node:node backend/services/shipping/ ./backend/services/shipping/
EXPOSE 8086
CMD ["node", "backend/services/shipping/index.mjs"]

FROM runtime AS analytics
ENV PORT=8087
COPY --chown=node:node backend/services/analytics/ ./backend/services/analytics/
EXPOSE 8087
CMD ["node", "backend/services/analytics/index.mjs"]

FROM runtime AS gateway
ENV PORT=8080 GATEWAY_PORT=8080
COPY --chown=node:node backend/infrastructure/gateway.mjs ./backend/infrastructure/gateway.mjs
EXPOSE 8080
CMD ["node", "backend/infrastructure/gateway.mjs"]

FROM runtime AS registry
ENV PORT=8079 REGISTRY_PORT=8079
COPY --chown=node:node backend/infrastructure/registry.mjs ./backend/infrastructure/registry.mjs
EXPOSE 8079
CMD ["node", "backend/infrastructure/registry.mjs"]
