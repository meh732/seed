export type AndroidModelPack = "en-fa" | "fa";
export type AndroidTtsVoice = "amir" | "gyro" | "ganji" | "ganji_adabi" | "system";
export type AndroidAbiMode = "arm64-v8a" | "both";
export type AndroidBuildType = "debug" | "release";

export interface AndroidBuildConfig {
  appName: string;
  packageName: string;
  wakeReply: string;
  modelPack: AndroidModelPack;
  ttsVoice: AndroidTtsVoice;
  abiMode: AndroidAbiMode;
  buildType: AndroidBuildType;
  includeVoiceEnrollment: boolean;
  includeAccessibilityControl: boolean;
  enableAutoUpdate: boolean;
  githubRepo: string;
}

export interface AndroidFile {
  path: string;
  name: string;
  language: "kotlin" | "xml" | "gradle" | "markdown" | "cpp" | "cmake" | "yaml" | "properties" | "proguard";
  category: "ci" | "core" | "service" | "ui" | "config" | "docs";
  description: string;
  content: string;
}
