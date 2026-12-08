FROM nginx:1.27-alpine

# Custom server config (cache policy + gzip)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Ship only what the site needs: no README, no git metadata
COPY index.html /usr/share/nginx/html/index.html
COPY img/ /usr/share/nginx/html/img/

EXPOSE 80

# Docker-level health check (Coolify's own HTTP check can stay enabled too)
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q --spider http://127.0.0.1/ || exit 1
