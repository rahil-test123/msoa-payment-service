FROM node:24.14.0-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8085 DATA_DIR=/app/data

# Install locked production dependencies before copying frequently changed source.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force \
    && mkdir -p /app/data && chown node:node /app/data

COPY --chown=node:node backend/services/payments/ ./backend/services/payments/
COPY --chown=node:node backend/shared/ ./backend/shared/
COPY --chown=node:node backend/communication/ ./backend/communication/
COPY --chown=node:node backend/infrastructure/registration.mjs ./backend/infrastructure/registration.mjs
COPY --chown=node:node backend/security/ ./backend/security/

USER node
EXPOSE 8085
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=6 \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "backend/services/payments/index.mjs"]
