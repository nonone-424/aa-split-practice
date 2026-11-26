import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.toto.tablesplit",
  appName: "Table Split",
  webDir: "out",
  ios: { contentInset: "never", allowsLinkPreview: false, backgroundColor: "#FFFCF5" },
};

export default config;
