import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.notsipbook.app",
  appName: "NotsipBook",
  webDir: "out",
  server: {
    hostname: "localhost",
    androidScheme: "http",
    cleartext: true,
  },
};

export default config;
