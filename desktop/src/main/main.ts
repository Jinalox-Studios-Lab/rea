// JINALOX Teardown — main process.
// Security posture: the UI is a sandboxed, context-isolated renderer with no
// Node access, a strict CSP, no navigation, no new windows, no permissions,
// and no network. Secrets and all system access stay in this process.

import { app, BrowserWindow, Menu, session, shell } from "electron";
import { join } from "node:path";
import { registerIpc } from "./ipc.js";

let mainWindow: BrowserWindow | null = null;

const RENDERER_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    title: "JINALOX Teardown",
    backgroundColor: "#e9ecea",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "..", "preload", "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  void mainWindow.loadFile(join(__dirname, "..", "renderer", "index.html"));
}

function lockDown(): void {
  const ses = session.defaultSession;
  // The UI loads only its own bundled files. Every network request is refused.
  ses.webRequest.onBeforeRequest((details, callback) => {
    const ok =
      details.url.startsWith("file://") ||
      details.url.startsWith("devtools://") ||
      details.url.startsWith("data:");
    callback({ cancel: !ok });
  });
  ses.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [RENDERER_CSP],
      },
    });
  });
  ses.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false),
  );
  ses.setPermissionCheckHandler(() => false);

  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-navigate", (event) => event.preventDefault());
    contents.on("will-redirect", (event) => event.preventDefault());
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      // Links in reports open in the user's browser, and only plain https ones.
      try {
        if (new URL(url).protocol === "https:") void shell.openExternal(url);
      } catch {
        // ignore malformed URLs
      }
      return { action: "deny" };
    });
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId("studio.jinalox.teardown");
    Menu.setApplicationMenu(null);
    lockDown();
    registerIpc(() => mainWindow);
    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
}
