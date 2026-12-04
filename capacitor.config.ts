import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.toto.tablesplit",
  appName: "Table Split",
  webDir: "out",
  // Load the deployed app so a web deploy updates the phone too. The native
  // plugins (camera, haptics, receipt OCR) keep working because the bridge is
  // injected into this allowed host.
  server: {
    url: "https://aa-split.a215445.workers.dev",
    allowNavigation: ["aa-split.a215445.workers.dev"],
  },
  ios: { contentInset: "never", allowsLinkPreview: false, backgroundColor: "#FFFCF5" },
};

export default config;
