# Similarity map demo (deck.gl)

**Live site:** [https://arishta.github.io/cbioportal-similarity-map-demo](https://arishta.github.io/cbioportal-similarity-map-demo)

## Deploy to GitHub Pages

1. Use this folder as the **root** of the GitHub repository  
   [github.com/arishta/cbioportal-similarity-map-demo](https://github.com/arishta/cbioportal-similarity-map-demo)  
   (repo name must be `cbioportal-similarity-map-demo` so the Pages URL matches the build `base` path).

2. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

3. **Use only one Pages workflow.** If GitHub created **`jekyll-gh-pages.yml`**, delete it from `.github/workflows/` (this app is **Vite**, not Jekyll). Keep **`deploy-github-pages.yml`** only.

4. Push to `main` (or `master`). The workflow **Deploy to GitHub Pages** builds with  
   `DEPLOY_BASE=/<repo-name>/` and publishes `dist/`.

Local preview with the same base as production:

```bash
DEPLOY_BASE=/cbioportal-similarity-map-demo/ npm run build:site
npx --yes serve dist -p 4173
# open http://127.0.0.1:4173/cbioportal-similarity-map-demo/
```

## Local dev

```bash
npm install
python3 coordinate_generator.py
npm run dev
```
