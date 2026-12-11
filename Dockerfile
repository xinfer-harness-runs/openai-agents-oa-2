FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@10.33.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src src
COPY scripts scripts
RUN pnpm build && pnpm prune --prod

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY package.json ./
COPY src/web/index.html src/web/index.html
ENV CGROUP_ROOT=/sys/fs/cgroup
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
