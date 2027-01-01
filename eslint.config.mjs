import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["{app,components}/**/*.{jsx,tsx,js,ts}"],
    ignores: ["components/Modal.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...[
        'JSXOpeningElement[name.name="dialog"]',
        'JSXAttribute[name.name="role"][value.value=/^(alert)?dialog$/]',
        'JSXAttribute[name.name="aria-modal"]',
        'CallExpression[callee.property.name="showModal"]',
        // SchemaGuard replaces the page. Only flag full-screen dimming layers.
        'JSXAttribute[name.name="className"][value.value=/fixed/][value.value=/inset-0/][value.value=/bg-black/]',
      ].map(selector => ({ selector, message: "Use the shared <Modal> for dialogs." }))],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Claude Code worktrees and job scratch dirs — not project source
    ".claude/**",
    // Playwright export copies and flow archived builds — generated output, not source
    ".serve/**",
    ".flow/*-serve-*/**",
  ]),
]);

export default eslintConfig;
