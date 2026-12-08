# Blue Ocean Academy

Landing page for Blue Ocean Academy — small, six-week cohorts in data, product and
applied AI. Single static page, no build step, no dependencies beyond Google Fonts.

**Live:** https://academy.apps.blueocean.monster

## Contents

- `index.html` — the whole site (HTML + CSS + JS in one file). Three dark-blue themes
  selectable from the header (Abyss, Lagoon, Drift, Shoal, Dusk); the choice persists in `localStorage`
- `img/` — marine photography, one hero per theme plus band images (CC BY-SA 4.0, credited in the footer)
- `Dockerfile` + `nginx.conf` — nginx image serving the page with cache revalidation
  (no-cache + ETag) and gzip
- `.dockerignore` — keeps docs and git metadata out of the image

## Run locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Then http://localhost:8000

## Deploy

Built as a static nginx image:

```bash
docker build -t academy .
docker run --rm -p 8080:80 academy
```

`nginx.conf` sends `Cache-Control: no-cache` so a content change appears on the next
reload without a hard refresh; unchanged files still answer 304 via ETag.

In Coolify the application is a Dockerfile build from this repository, branch `main`,
with automatic deployment on push (same setup as Chalucet).

## Editing

Everything is in `index.html`: design tokens live in the `:root` block at the top of
the stylesheet, the three programs are `<article class="card">` blocks, and the only
JavaScript sets the footer year.
