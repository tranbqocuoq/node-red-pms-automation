FROM node:22-alpine

WORKDIR /usr/src/pms

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY settings.js flows.json flows_standalone.json ./
COPY lib ./lib
COPY public ./public
COPY scripts ./scripts
COPY docs ./docs

RUN mkdir -p data/logs && chown -R node:node /usr/src/pms

USER node

ENV PORT=1880
ENV TZ=Asia/Ho_Chi_Minh

EXPOSE 1880

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/pms/status || exit 1

CMD ["npm", "start"]
