# syntax=docker/dockerfile:1
# node:22-alpine, pinned 2026-09-21
FROM node:22-alpine@sha256:b6f26b36c8ff49624cfdac716b8ea1138d606df02586a77d364bb5536a634f85 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# jakarta.pmtiles + basemap-assets are downloaded into public/ by CI before this build
RUN npm run build

# nginxinc/nginx-unprivileged:1.31.7-alpine (mainline), pinned 2026-12-04: stable 1.30.6 has
# unfixed CRITICAL nginx CVEs and no 1.30.7 image yet; move back to stable once it ships.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
# Pull Alpine security fixes the upstream digest doesn't carry yet (trivy gates the build).
USER 0
# hadolint ignore=DL3017
RUN apk upgrade --no-cache
USER 101
COPY deploy/nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY deploy/nginx/site.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
# hadolint ignore=DL3025
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
