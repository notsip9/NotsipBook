import { defineRailway, github, project, service, volume } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "NotsipBook-api";
export default defineRailway(() => {
  const media = volume("NotsipBook persistent media", {
    region: "iad",
    sizeMB: 500,
  });

  const NotsipBookApi = service("NotsipBook-api", {
    source: github("notsip9/NotsipBook", { branch: "main", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "Dockerfile.railway" },
    start: "sh -c 'mkdir -p /tmp/notsipbook-media/notsipbook && chown node:node /tmp/notsipbook-media/notsipbook && exec su-exec node:node node scripts/ops/start-unified-service.mjs'",
    healthcheck: "/health",
    healthcheckTimeout: 300,
    replicas: { "iad": 1 },
    networking: { privateNetworkEndpoint: "notsipbook-api" },
    volumeMounts: {
      "/tmp/notsipbook-media/notsipbook": media,
    },
  });

  return project("NotsipBook", {
    variables: { managed: false },
    resources: [NotsipBookApi, media],
  });
});
