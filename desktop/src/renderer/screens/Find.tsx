import { useEffect, useMemo, useState } from "react";
import type {
  AndroidDevice,
  AndroidPackage,
  InstalledApp,
  PublicSettings,
  Target,
} from "../../shared/types";
import { api, errorText } from "../api";
import { SignatureBanner } from "../SignatureBanner";

type Source = "pc" | "android" | "iphone" | "file";

const SOURCES: { id: Source; label: string }[] = [
  { id: "pc", label: "This PC" },
  { id: "android", label: "Android phone" },
  { id: "iphone", label: "iPhone app" },
  { id: "file", label: "File or folder" },
];

interface Props {
  settings: PublicSettings | null;
  busy: boolean;
  onStart(target: Target): void;
  onSetup(): void;
}

export function FindScreen({ settings, busy, onStart, onSetup }: Props) {
  const [source, setSource] = useState<Source>("pc");
  const [target, setTarget] = useState<Target | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const choose = async (label: string, job: () => Promise<Target | null>) => {
    setError(null);
    setWorking(label);
    try {
      const t = await job();
      if (t) setTarget(t);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setWorking(null);
    }
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (!file) return;
    const path = api.finder.pathForFile(file);
    if (path)
      void choose("Reading the file", () => api.finder.describePath(path));
  };

  const canRun = !!target && !busy && !!settings?.hasApiKey;

  return (
    <section
      className={`screen find${dragging ? " is-dragging" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <header className="screen-head">
        <h1>What should we take apart?</h1>
        <p className="lede">
          Pick an app from this PC or your phone, or drop any file here.
        </p>
      </header>

      {settings && !settings.hasApiKey && (
        <div className="notice">
          <p>
            Teardowns use Claude. Add your API key once and it stays encrypted
            on this PC.
          </p>
          <button className="btn" onClick={onSetup}>
            Add API key
          </button>
        </div>
      )}

      <div className="segmented" role="tablist" aria-label="Where the app is">
        {SOURCES.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={source === s.id}
            className={source === s.id ? "is-on" : ""}
            onClick={() => {
              setSource(s.id);
              setError(null);
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="finder-body">
        {source === "pc" && (
          <PcApps
            onPick={(app) =>
              void choose("Reading the app", () =>
                api.finder.describePath(app.path!, "windows"),
              )
            }
          />
        )}
        {source === "android" && (
          <AndroidApps
            onPick={(serial, pkg) =>
              void choose(`Copying ${pkg} from your phone`, () =>
                api.finder.androidPull(serial, pkg),
              )
            }
          />
        )}
        {source === "iphone" && (
          <div className="pane-empty">
            <p>
              Choose the app's <strong>.ipa</strong> file. App Store copies are
              encrypted by Apple, so their code can't be read. The teardown
              still covers resources, settings, frameworks and web content, and
              says what it couldn't see.
            </p>
            <p className="hint">
              Apple's FairPlay key lives on the device and can't be supplied
              here. To read the code, decrypt the app on a jailbroken iPhone
              (e.g. frida-ios-dump), then drop that .ipa in — the teardown
              detects it's decrypted and goes all the way.
            </p>
            <button
              className="btn"
              onClick={() =>
                void choose("Checking the iPhone app", async () => {
                  const path = await api.settings.pickFile([
                    { name: "iPhone app", extensions: ["ipa"] },
                  ]);
                  return path ? api.finder.importIpa(path) : null;
                })
              }
            >
              Choose .ipa file
            </button>
          </div>
        )}
        {source === "file" && (
          <div className="pane-empty">
            <p>
              Drop an .exe, .dll, .apk, .ipa, .asar or an app's folder anywhere
              on this screen, or browse for one.
            </p>
            <div className="row">
              <button
                className="btn"
                onClick={() =>
                  void choose("Reading the file", () => api.finder.pickTarget())
                }
              >
                Browse for a file
              </button>
              <button
                className="btn btn-quiet"
                onClick={() =>
                  void choose("Reading the folder", async () => {
                    const path = await api.settings.pickFolder();
                    return path ? api.finder.describePath(path) : null;
                  })
                }
              >
                Choose a folder
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="dock" aria-live="polite">
        {error ? (
          <p className="dock-error">{error}</p>
        ) : working ? (
          <p className="dock-status">{working}…</p>
        ) : target ? (
          <div className="dock-target">
            <strong>{target.label}</strong>
            <span className="dock-path" title={target.path}>
              {target.path}
            </span>
            {target.notes.some((n) => n.includes("ENCRYPTED")) && (
              <span className="tag tag-warn">Encrypted binary</span>
            )}
          </div>
        ) : (
          <p className="dock-status">Nothing picked yet.</p>
        )}
        <button
          className="btn btn-primary"
          disabled={!canRun}
          onClick={() => target && onStart(target)}
        >
          {busy ? "A teardown is running" : "Tear it down"}
        </button>
      </footer>
    </section>
  );
}

function PcApps({ onPick }: { onPick(app: InstalledApp): void }) {
  const [apps, setApps] = useState<InstalledApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  const load = () => {
    setError(null);
    setApps(null);
    api.finder.windowsApps().then(setApps, (e) => setError(errorText(e)));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (apps ?? []).filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        (a.publisher ?? "").toLowerCase().includes(q),
    );
  }, [apps, query]);

  if (error)
    return (
      <div className="pane-empty">
        <p>{error}</p>
      </div>
    );

  return (
    <div className="picker">
      <div className="picker-tools">
        <input
          className="search"
          type="search"
          placeholder="Search installed apps"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <span className="count">
          {apps ? `${shown.length} of ${apps.length}` : "Looking…"}
        </span>
        <button className="btn btn-quiet" onClick={load}>
          Refresh
        </button>
      </div>
      <ul className="rows" role="listbox" aria-label="Installed apps">
        {shown.map((app) => {
          const key = `${app.name}|${app.version}`;
          const usable = !!app.path;
          return (
            <li key={key}>
              <button
                role="option"
                aria-selected={picked === key}
                className={`row-btn${picked === key ? " is-on" : ""}`}
                disabled={!usable}
                onClick={() => {
                  setPicked(key);
                  onPick(app);
                }}
              >
                <span className="row-name">{app.name}</span>
                <span className="row-meta">
                  {[app.publisher, app.version].filter(Boolean).join(", ")}
                </span>
                <span className="row-kind">
                  {usable
                    ? app.kind === "store"
                      ? "Store app"
                      : "Desktop app"
                    : "No install folder"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AndroidApps({
  onPick,
}: {
  onPick(serial: string, pkg: string): void;
}) {
  const [devices, setDevices] = useState<AndroidDevice[] | null>(null);
  const [serial, setSerial] = useState<string | null>(null);
  const [packages, setPackages] = useState<AndroidPackage[] | null>(null);
  const [includeSystem, setIncludeSystem] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadDevices = () => {
    setError(null);
    setDevices(null);
    api.finder.androidDevices().then(
      (d) => {
        setDevices(d);
        const ready = d.find((x) => x.state === "device");
        setSerial(ready ? ready.serial : null);
      },
      (e) => setError(errorText(e)),
    );
  };
  useEffect(loadDevices, []);

  useEffect(() => {
    if (!serial) return;
    setPackages(null);
    api.finder
      .androidPackages(serial, includeSystem)
      .then(setPackages, (e) => setError(errorText(e)));
  }, [serial, includeSystem]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (packages ?? []).filter(
      (p) => !q || p.name.toLowerCase().includes(q),
    );
  }, [packages, query]);

  if (error) {
    return (
      <div className="pane-empty">
        <p>{error}</p>
        <button className="btn btn-quiet" onClick={loadDevices}>
          Try again
        </button>
      </div>
    );
  }
  if (devices && devices.length === 0) {
    return (
      <div className="pane-empty">
        <p>
          No phone found. Connect it by USB, turn on{" "}
          <strong>USB debugging</strong> in Developer options, and tap “Allow”
          on the phone.
        </p>
        <button className="btn" onClick={loadDevices}>
          Look again
        </button>
      </div>
    );
  }
  const unauthorized = devices?.find((d) => d.state === "unauthorized");

  return (
    <div className="picker">
      <div className="picker-tools">
        {devices && devices.length > 1 && (
          <select
            className="select"
            value={serial ?? ""}
            onChange={(e) => setSerial(e.target.value)}
            aria-label="Phone"
          >
            {devices.map((d) => (
              <option
                key={d.serial}
                value={d.serial}
                disabled={d.state !== "device"}
              >
                {d.model ?? d.serial}{" "}
                {d.state !== "device" ? `(${d.state})` : ""}
              </option>
            ))}
          </select>
        )}
        <input
          className="search"
          type="search"
          placeholder="Search apps on the phone"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={includeSystem}
            onChange={(e) => setIncludeSystem(e.target.checked)}
          />
          Include system apps
        </label>
        <button className="btn btn-quiet" onClick={loadDevices}>
          Refresh
        </button>
      </div>
      {unauthorized && !serial && (
        <p className="hint">
          Unlock the phone and tap “Allow USB debugging”, then refresh.
        </p>
      )}
      <ul className="rows" role="listbox" aria-label="Apps on the phone">
        {!packages && serial && (
          <li className="rows-wait">Reading the phone's apps…</li>
        )}
        {shown.map((p) => (
          <li key={p.name}>
            <button
              role="option"
              aria-selected={false}
              className="row-btn"
              onClick={() => serial && onPick(serial, p.name)}
            >
              <span className="row-name">{p.name}</span>
              <span className="row-kind">
                {p.system ? "System app" : "Installed app"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
