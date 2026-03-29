import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages project sites need base "/repo-name/". Set at build time, e.g.:
//   DEPLOY_BASE=/my-repo/ npm run build
const base = process.env.DEPLOY_BASE || "/";

export default defineConfig({
  base,
  plugins: [react()],
  optimizeDeps: {
    include: ["@deck.gl/core", "@deck.gl/layers", "@deck.gl/react"],
  },
});
