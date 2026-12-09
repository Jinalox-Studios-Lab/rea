const UPPER = new Set([
  "pe",
  "elf",
  "apk",
  "adb",
  "dwarf",
  "evm",
  "ui",
  "js",
  "ipa",
  "api",
  "asar",
  "wasm",
  "objc",
  "jni",
  "dex",
  "pdb",
  "sql",
  "http",
  "html",
  "css",
  "il2cpp",
  "ida",
  "gdb",
  "id",
  "url",
  "xml",
  "json",
  "abi",
  "tls",
  "rpc",
  "cpu",
  "gpu",
]);

/** "inspect_pe_certificates" → "Inspect PE certificates" */
export function humanizeTool(name: string): string {
  const words = name
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) =>
      UPPER.has(w.toLowerCase()) ? w.toUpperCase() : w.toLowerCase(),
    );
  if (words.length === 0) return name;
  if (!UPPER.has(words[0].toLowerCase()))
    words[0] = words[0][0].toUpperCase() + words[0].slice(1);
  return words.join(" ");
}

export function compactNumber(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const SOURCE_LABEL = {
  windows: "Installed on this PC",
  android: "Android phone",
  ios: "iPhone app",
  file: "File or folder",
} as const;
