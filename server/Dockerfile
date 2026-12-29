# Optional Linux host. Use the Pachinko source root as the build context.
FROM node:24-bookworm-slim
WORKDIR /app
COPY web/ web/
COPY server/*.mjs server/
COPY pool-service/drizzle/*.sql pool-service/drizzle/
COPY pool-service/lib/progressive.mjs pool-service/lib/service.mjs pool-service/lib/auth.mjs pool-service/lib/player.mjs pool-service/lib/rooms.mjs pool-service/lib/
COPY pool-service/public/hall* pool-service/public/favicon.svg pool-service/public/
RUN mkdir /data && chown node:node /data
VOLUME ["/data"]
EXPOSE 8787
USER node
ENTRYPOINT ["node","server/start.mjs","--bind","0.0.0.0","--data","/data/tamaya.sqlite"]
