FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global pnpm@10 && pnpm install --frozen-lockfile
COPY . .
RUN sed -e 's/testhou.merchantsale.store/mainhou.nnlife.store/g' \
        -e 's/testc.merchantsale.store/umaomao.com/g' \
        -e 's/VITE_ENABLE_BROWSER_MOCK=Y/VITE_ENABLE_BROWSER_MOCK=N/g' \
        .env.production > .env.production.local && pnpm build
RUN apt-get update && apt-get install -y --no-install-recommends webp ca-certificates \
    && rm -rf /var/lib/apt/lists/* && node server/images.mjs

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends nginx ca-certificates \
    && rm -rf /var/lib/apt/lists/* /etc/nginx/sites-enabled/default
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server ./server
RUN printf '%s\n' 'server { listen 80; root /app/dist; include /app/server/storefront.conf; }' \
    > /etc/nginx/conf.d/storefront.conf && nginx -t
EXPOSE 80
CMD ["node", "server/production.mjs"]
