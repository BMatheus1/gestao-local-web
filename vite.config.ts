import { cloudConfig } from "./src/cloud-config";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ command, mode }) => {
  const buildId = process.env.CF_PAGES_COMMIT_SHA || Date.now().toString(36);
  const workerInfo = "update-" + buildId + ".js";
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
    define:{__GL_BUILD__:JSON.stringify({id:buildId,date:new Date().toISOString()})},
    build: { outDir: demo ? "dist-demo" : "dist" },
    plugins: [
      {
        name: "gestao-local-build",
        generateBundle() {
          this.emitFile({type:"asset",fileName:workerInfo,source:
            `self.addEventListener("message",event=>{
              if(event.data?.type==="GL_VERSION") event.ports[0]?.postMessage(${JSON.stringify(buildId)});
              if(event.data?.type==="GL_TAB_COUNT") event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(windows=>event.ports[0]?.postMessage(windows.filter(w=>w.url.startsWith(self.registration.scope)).length)));
            });`});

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
        includeAssets:["google-sign-in.png","google-sign-in-font.ttf"],
        workbox:{importScripts:["/"+workerInfo]},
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
