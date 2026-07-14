import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const config = [
  ...nextCoreWebVitals,
  {
    ignores: [
      ".gradle-user/**",
      ".next/**",
      ".runtime/**",
      "backups/**",
      "dist-backend/**",
      "node_modules/**",
      "out/**",
      "public/storage/**",
      "components/ui/sidebar.tsx",
    ],
  },
  {
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
];

export default config;
