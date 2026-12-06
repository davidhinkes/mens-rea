# Mens Rea, self-hosted: the game plus a small Go server that holds your Claude API key.
#
#   docker build -t mens-rea .
#   docker run --rm -p 8080:8080 -e ANTHROPIC_API_KEY=sk-ant-... -e ACCESS_CODE=pick-one \
#     -v mens-rea-data:/data mens-rea
#
# Or: cp .env.example .env, fill it in, then `docker compose up -d`.

# ---- game (TypeScript -> static files) ----
FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build

# ---- server (Go, standard library only) ----
FROM golang:1.24-alpine AS server
WORKDIR /src
COPY server/ ./
RUN go test ./... && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /mens-rea .

# ---- runtime ----
FROM alpine:3.20
RUN adduser -D -H -u 10001 mensrea && mkdir -p /data && chown mensrea /data
COPY --from=server /mens-rea /usr/local/bin/mens-rea
COPY --from=web /app/dist /srv/mens-rea
# Saves live in /data: mount a volume there (compose and Railway both do).
ENV PORT=8080 STATIC_DIR=/srv/mens-rea DATA_DIR=/data
USER mensrea
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
ENTRYPOINT ["mens-rea"]
