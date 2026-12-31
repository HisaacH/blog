FROM node:22-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund \
    --registry=https://registry.npmjs.org/ --replace-registry-host=always

COPY README.md ./
COPY .vuepress/ ./.vuepress/
COPY blogs/ ./blogs/
COPY docs/ ./docs/
COPY halo/announcement.mjs halo/content.mjs ./halo/
COPY server/ ./server/

ENV NODE_ENV=production \
    BLOG_HOST=0.0.0.0 \
    BLOG_PORT=8080

USER node
EXPOSE 8080
CMD ["node", "server/index.mjs", "--halo"]

ARG BLOG_SOURCE_HASH
LABEL cn.isaacyn.blog.source-hash=$BLOG_SOURCE_HASH
