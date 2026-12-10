// The only bridge between the UI and the system. It exposes a fixed set of
// calls, never ipcRenderer itself, so the UI can't reach arbitrary channels.

import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { TeardownApi, TeardownEvent } from "../shared/types";

const invoke = (channel: string, ...args: unknown[]) =>
  ipcRenderer.invoke(channel, ...args);

const api: TeardownApi = {
  settings: {
    get: () => invoke("settings:get"),
    update: (patch) => invoke("settings:update", patch),
    setApiKey: (key) => invoke("settings:setApiKey", key),
    clearApiKey: () => invoke("settings:clearApiKey"),
    testApiKey: () => invoke("settings:testApiKey"),
    pickFolder: () => invoke("settings:pickFolder"),
    pickFile: (filters) => invoke("settings:pickFile", filters),
  },
  finder: {
    windowsApps: () => invoke("finder:windowsApps"),
    androidDevices: () => invoke("finder:androidDevices"),
    androidPackages: (serial, includeSystem) =>
      invoke("finder:androidPackages", serial, includeSystem),
    androidPull: (serial, pkg) => invoke("finder:androidPull", serial, pkg),
    importIpa: (path) => invoke("finder:importIpa", path),
    describePath: (path, source) => invoke("finder:describePath", path, source),
    pickTarget: () => invoke("finder:pickTarget"),
    pathForFile: (file) => webUtils.getPathForFile(file),
  },
  teardown: {
    start: (target) => invoke("teardown:start", target),
    stop: () => invoke("teardown:stop"),
    answerApproval: (requestId, allow) =>
      invoke("teardown:answerApproval", requestId, allow),
    onEvent: (listener) => {
      const wrapped = (_e: unknown, event: TeardownEvent) => listener(event);
      ipcRenderer.on("teardown:event", wrapped);
      return () => ipcRenderer.removeListener("teardown:event", wrapped);
    },
  },
  reports: {
    list: () => invoke("reports:list"),
    read: (id) => invoke("reports:read", id),
    remove: (id) => invoke("reports:remove", id),
    exportMarkdown: (id) => invoke("reports:exportMarkdown", id),
    exportPdf: (id) => invoke("reports:exportPdf", id),
    reveal: (id) => invoke("reports:reveal", id),
  },
  toolkit: {
    check: () => invoke("toolkit:check"),
  },
};

contextBridge.exposeInMainWorld("teardown", api);
