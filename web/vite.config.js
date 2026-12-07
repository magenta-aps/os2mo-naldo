import { sveltekit } from "@sveltejs/kit/vite"
import { svelteTesting } from "@testing-library/svelte/vite"
import { defineConfig } from "vitest/config"

export default defineConfig({
  // svelteTesting resolves svelte to its browser build under vitest; the
  // server build has no `mount`, so component tests cannot render without it.
  plugins: [sveltekit(), svelteTesting()],
  // Keep vitest away from the playwright specs in e2e/.
  test: {
    include: ["tests/**/*.test.ts"],
  },
})
