import { cloudConfig } from "./src/cloud-config";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ command, mode }) => {
  const demo = mode === "demo";
  if (demo && process.env.CF_PAGES)
    throw Error("A publicação comercial exige autenticação.");
  if (command === "build" && !demo) {
    const env = loadEnv(mode, process.cwd(), "VITE_");
    if (!cloudConfig(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY))
      throw Error(
        "Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no ambiente de build.",
      );
  }
  return {
    build: { outDir: demo ? "dist-demo" : "dist" },
    plugins: [
      {
        name: "gestao-local-build",
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "version.json",
            source: JSON.stringify({
              commit: process.env.CF_PAGES_COMMIT_SHA || null,
              mode: demo ? "demo" : "authenticated",
            }),
          });
        },
      },
      react(),
      tailwind(),
      VitePWA({
        registerType: "prompt",
        manifest: {
          id: "/",
          name: "Gestão Local",
          short_name: "Gestão Local",
          description: "Gestão financeira e empresarial",
          lang: "pt-BR",
          start_url: "/",
          display: "standalone",
          theme_color: "#173c36",
          background_color: "#f6f7f4",
          icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
        },
      }),
    ],
  };
});
