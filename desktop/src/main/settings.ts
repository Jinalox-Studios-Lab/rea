// App settings. The Claude API key is encrypted with Electron safeStorage
// (Windows DPAPI, bound to the signed-in Windows user) and never leaves the
// main process: the renderer only learns whether a key is stored.

import { app, safeStorage } from "electron";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ModelId, PublicSettings } from "../shared/types.js";
import { writeFileAtomic } from "./fsUtil.js";

export const MODELS: readonly ModelId[] = [
  "claude-sonnet-5-5",
  "claude-opus-5-5",
  "claude-haiku-5-5",
];

const StoredSchema = z.object({
  model: z
    .enum(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"])
    .default("claude-sonnet-5-5"),
  maxSteps: z.number().int().min(5).max(200).default(40),
  adbPath: z.string().min(1).nullable().default(null),
  ghidraDir: z.string().min(1).nullable().default(null),
  jadxJar: z.string().min(1).nullable().default(null),
  encryptedApiKey: z.string().nullable().default(null),
});
type Stored = z.infer<typeof StoredSchema>;

export const SettingsPatchSchema = z
  .object({
    model: z.enum(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"]),
    maxSteps: z.number().int().min(5).max(200),
    adbPath: z.string().min(1).max(4096).nullable(),
    ghidraDir: z.string().min(1).max(4096).nullable(),
    jadxJar: z.string().min(1).max(4096).nullable(),
  })
  .partial()
  .strict();

const ApiKeySchema = z
  .string()
  .trim()
  .min(20, "That doesn't look like a Claude API key.")
  .max(512)
  .regex(/^sk-ant-[A-Za-z0-9_-]+$/, "Claude API keys start with sk-ant-.");

let cache: Stored | null = null;

function settingsPath(): string {
  return join(app.getPath("userData"), "settings.json");
}

async function load(): Promise<Stored> {
  if (cache) return cache;
  try {
    cache = StoredSchema.parse(
      JSON.parse(await readFile(settingsPath(), "utf8")),
    );
  } catch {
    cache = StoredSchema.parse({});
  }
  return cache;
}

async function save(next: Stored): Promise<void> {
  await writeFileAtomic(settingsPath(), JSON.stringify(next, null, 2));
  cache = next;
}

async function toPublic(s: Stored): Promise<PublicSettings> {
  return {
    hasApiKey: s.encryptedApiKey !== null,
    encryptionAvailable: await safeStorage.isAsyncEncryptionAvailable(),
    model: s.model,
    maxSteps: s.maxSteps,
    adbPath: s.adbPath,
    ghidraDir: s.ghidraDir,
    jadxJar: s.jadxJar,
  };
}

export async function getSettings(): Promise<Stored> {
  return load();
}

export async function getPublicSettings(): Promise<PublicSettings> {
  return toPublic(await load());
}

export async function updateSettings(patch: unknown): Promise<PublicSettings> {
  const parsed = SettingsPatchSchema.parse(patch);
  const next = { ...(await load()), ...parsed };
  await save(next);
  return toPublic(next);
}

export async function setApiKey(raw: unknown): Promise<PublicSettings> {
  const key = ApiKeySchema.parse(raw);
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error(
      "Windows encrypted storage isn't available, so the key can't be saved safely.",
    );
  }
  const encrypted = await safeStorage.encryptStringAsync(key);
  const next = {
    ...(await load()),
    encryptedApiKey: encrypted.toString("base64"),
  };
  await save(next);
  return toPublic(next);
}

export async function clearApiKey(): Promise<PublicSettings> {
  const next = { ...(await load()), encryptedApiKey: null };
  await save(next);
  return toPublic(next);
}

/** Main-process only. Never send the result over IPC. */
export async function readApiKey(): Promise<string | null> {
  const s = await load();
  if (s.encryptedApiKey === null) return null;
  const { result } = await safeStorage.decryptStringAsync(
    Buffer.from(s.encryptedApiKey, "base64"),
  );
  return result;
}
