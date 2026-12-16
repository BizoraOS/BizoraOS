import config from "@stellaros/config/eslint/base";
import { defineConfig } from "eslint/config";

export default defineConfig(config, {
  languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } },
});
