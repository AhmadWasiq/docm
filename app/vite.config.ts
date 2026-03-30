import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    // Temporarily disabled componentTagger to test if it causes blinking
    // mode === 'development' &&
    // componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // Ensure only one instance of React is used
      // react: path.resolve(__dirname, "./node_modules/react"),
      // "react-dom": path.resolve(__dirname, "./node_modules/react-dom"),
    },
    // Deduplicate React/React DOM and their types
    dedupe: ['react', 'react-dom', '@types/react'],
  },
  optimizeDeps: {
    include: [
      '@atlaskit/pragmatic-drag-and-drop',
      // Include sub-paths explicitly might also help if the above isn't enough
      '@atlaskit/pragmatic-drag-and-drop/element/adapter',
      '@atlaskit/pragmatic-drag-and-drop/combine',
      // '@atlaskit/pragmatic-drag-and-drop/monitor',
      // We also use /element/pointer-outside-of-preview and /element/set-custom-native-drag-preview
      // Let's add those too for completeness.
      '@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview',
      '@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview',
    ],
  },
  build: {
    rollupOptions: {
      // External dependencies that shouldn't be bundled
      external: [],
    },
  },
}));
