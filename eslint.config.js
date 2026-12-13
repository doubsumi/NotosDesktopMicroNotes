import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "coverage/", ".toolchain/", "src-tauri/"] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
);
