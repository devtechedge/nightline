import { defineConfig } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
    {
        ignores: ["dist/**", ".next/**", "out/**", "build/**", "playwright-report/**", "test-results/**"],
    },
    {
        extends: [...next],
    },
]);
