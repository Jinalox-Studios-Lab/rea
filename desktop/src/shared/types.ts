// Types shared by the main process, preload and renderer.
// Nothing in here may import Node or Electron: the renderer bundles it too.

export type TargetSource = "windows" | "android" | "ios" | "file";

/** Something the user picked to tear down. `path` is always a local absolute path. */
export interface SignatureVerdict {
  /** "signed" = validly signed; "unsigned" = no signature; "invalid" = signed but broken; "unknown" = couldn't tell. */
  state: "signed" | "unsigned" | "invalid" | "unknown";
  schemes: string[];
  /** Signer certificate SHA-256 fingerprints, lowercase hex. Compare against the developer's known cert. */
  fingerprints: string[];
  detail: string;
}

export interface Target {
  label: string;
  path: string;
  source: TargetSource;
  /** Facts the app learned while locating the target, passed to the agent as context. */
  notes: string[];
  /** For APK targets: who the package is signed by. The app never claims a signer is genuine. */
  signature?: SignatureVerdict;
}

export interface InstalledApp {
  kind: "desktop" | "store";
  name: string;
  version: string | null;
  publisher: string | null;
  /** Best local path to analyze: the install folder, or the main executable. */
  path: string | null;
}

export interface AndroidDevice {
  serial: string;
  state: string;
  model: string | null;
}

export interface AndroidPackage {
  name: string;
  system: boolean;
}

export type ModelId =
  | "claude-sonnet-5-5"
  | "claude-opus-5-5"
  | "claude-haiku-5-5";

export interface PublicSettings {
  hasApiKey: boolean;
  encryptionAvailable: boolean;
  model: ModelId;
  maxSteps: number;
  adbPath: string | null;
  ghidraDir: string | null;
  jadxJar: string | null;
}

export interface ToolkitCheck {
  name: string;
  ok: boolean;
  detail: string | null;
  remediation: string | null;
}

export type ToolState = "running" | "done" | "error" | "denied" | "waiting";

export type TeardownEvent =
  | { type: "status"; text: string }
  | { type: "text"; delta: string }
  | { type: "turn" }
  | {
      type: "tool";
      id: string;
      name: string;
      state: ToolState;
      summary: string;
    }
  | {
      type: "usage";
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
    }
  | {
      type: "approval";
      requestId: string;
      tool: string;
      reason: string;
      input: string;
    }
  | { type: "done"; reportId: string }
  | { type: "error"; message: string };

export interface ReportMeta {
  id: string;
  title: string;
  target: Target;
  model: ModelId;
  createdAt: string;
  steps: number;
  inputTokens: number;
  outputTokens: number;
  stopped: boolean;
}

export interface Report {
  meta: ReportMeta;
  markdown: string;
}

/** The API the preload script exposes to the renderer as `window.teardown`. */
export interface TeardownApi {
  settings: {
    get(): Promise<PublicSettings>;
    update(
      patch: Partial<
        Pick<
          PublicSettings,
          "model" | "maxSteps" | "adbPath" | "ghidraDir" | "jadxJar"
        >
      >,
    ): Promise<PublicSettings>;
    setApiKey(key: string): Promise<PublicSettings>;
    clearApiKey(): Promise<PublicSettings>;
    testApiKey(): Promise<{ ok: boolean; message: string }>;
    pickFolder(): Promise<string | null>;
    pickFile(
      filters: { name: string; extensions: string[] }[],
    ): Promise<string | null>;
  };
  finder: {
    windowsApps(): Promise<InstalledApp[]>;
    androidDevices(): Promise<AndroidDevice[]>;
    androidPackages(
      serial: string,
      includeSystem: boolean,
    ): Promise<AndroidPackage[]>;
    androidPull(serial: string, pkg: string): Promise<Target>;
    importIpa(path: string): Promise<Target>;
    describePath(path: string, source?: "windows" | "file"): Promise<Target>;
    pickTarget(): Promise<Target | null>;
    pathForFile(file: File): string;
  };
  teardown: {
    start(target: Target): Promise<void>;
    stop(): Promise<void>;
    answerApproval(requestId: string, allow: boolean): Promise<void>;
    onEvent(listener: (event: TeardownEvent) => void): () => void;
  };
  reports: {
    list(): Promise<ReportMeta[]>;
    read(id: string): Promise<Report>;
    remove(id: string): Promise<void>;
    exportMarkdown(id: string): Promise<boolean>;
    exportPdf(id: string): Promise<boolean>;
    reveal(id: string): Promise<void>;
  };
  toolkit: {
    check(): Promise<ToolkitCheck[]>;
  };
}
