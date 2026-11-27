import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

/** "http://localhost/AI-Marking" -> "http://localhost"; "" when unset or not a URL. */
const originOf = (url?: string) => {
  try { return url ? new URL(url).origin : '' } catch { return '' }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const isDev = mode === 'development'
  const env = loadEnv(mode, process.cwd(), '')
  // The image repo (VITE_REPO_BASE) and blob storage (VITE_BLOB_REPO_BASE) serve
  // page images without an Access-Control-Allow-Origin header: <img> renders
  // them, but fetch() - which the Download buttons need, to read the bytes - is
  // blocked by CORS. In development these proxies make those reads same-origin;
  // fetchImageBlob in OCREvaluation.tsx maps an image URL onto them. A
  // production build needs the repo host itself to send the CORS header.
  const repoOrigin = originOf(env.VITE_REPO_BASE)
  const blobOrigin = originOf(env.VITE_BLOB_REPO_BASE)
  const repoProxies = {
    ...(repoOrigin ? {
      '/__repo-proxy': {
        target: repoOrigin,
        changeOrigin: true,
        secure: false,
        rewrite: (p: string) => p.replace(/^\/__repo-proxy/, ''),
      },
    } : {}),
    ...(blobOrigin ? {
      '/__blob-proxy': {
        target: blobOrigin,
        changeOrigin: true,
        secure: false,
        rewrite: (p: string) => p.replace(/^\/__blob-proxy/, ''),
      },
    } : {}),
  }
  return {
    server: isDev
      ? {
        host: "::",
        port: 8081,
        cors: {
          origin: true,
          credentials: true,
        },
        // Ignore zip archives and other binary/non-source files so Windows
        // file-system watchers never try to lock them (prevents EBUSY crash).
        watch: {
          ignored: [
            '**/*.zip',
            '**/*.xlsx',
            '**/*.pdf',
            '**/node_modules/**',
            '**/dist/**',
            '**/.git/**',
          ],
        },
        // Dev-only proxy. In production, your app will call the absolute API URL directly.
        proxy: {
          '/api': {
            target: 'https://aimarking.z29.web.core.windows.net/',
            changeOrigin: true,
            secure: false,
            rewrite: (p) => p.replace(/^\/api/, '/ai-apps/api'),
          },
          // The image repo serves page images without an Access-Control-Allow-Origin
          // header, so <img> renders them but fetch() is blocked. Downloading needs
          // to read the bytes, so route those reads through the dev server to make
          // them same-origin.
          '/ICMEOcrRepo': {
            target: 'https://ailevate-poc.excelsoftcorp.com',
            changeOrigin: true,
            secure: false,
          },
          // Same idea for whichever host VITE_REPO_BASE / VITE_BLOB_REPO_BASE name.
          ...repoProxies,
        },
      }
      : {
        host: "::",
        port: 8081,
        cors: {
          origin: true,
          credentials: true,
        },
        watch: {
          ignored: ['**/*.zip', '**/*.xlsx', '**/*.pdf', '**/node_modules/**', '**/dist/**'],
        },
      },
    plugins: [
      react(),
      isDev && componentTagger(),
    ].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: {
      // The only files above Vite's default 500 kB warning are the Excel export
      // library (exceljs, ~940 kB) - downloaded only when an export is made - and
      // the OCR evaluation page itself. Raised so the build output flags a real
      // regression instead of warning on every build.
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          // Libraries change far less often than the app, so they get their own
          // long-cached files instead of being re-downloaded with every release.
          // The pages themselves are split per route in App.tsx (React.lazy), and
          // the export/ZIP libraries (exceljs, xlsx, jszip) are imported on first
          // use, so each of those becomes its own on-demand file.
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query'],
            'vendor-ui': ['lucide-react', 'sonner', '@radix-ui/react-dialog', '@radix-ui/react-select',
              '@radix-ui/react-tooltip', '@radix-ui/react-dropdown-menu', '@radix-ui/react-scroll-area'],
          },
        },
      },
    },
  }
});
