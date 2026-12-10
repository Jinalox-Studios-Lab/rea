import { useCallback, useEffect, useReducer, useState } from "react";
import type {
  PublicSettings,
  Target,
  TeardownEvent,
  ToolState,
} from "../shared/types";
import { api, errorText } from "./api";
import { FindScreen } from "./screens/Find";
import { LibraryScreen } from "./screens/Library";
import { RunScreen } from "./screens/Run";
import { SetupScreen } from "./screens/Setup";

export type Screen = "find" | "run" | "library" | "setup";

export interface Part {
  n: number;
  id: string;
  name: string;
  state: ToolState;
  summary: string;
}

export interface RunState {
  target: Target | null;
  running: boolean;
  status: string;
  narration: string;
  parts: Part[];
  inputTokens: number;
  outputTokens: number;
  approval: {
    requestId: string;
    tool: string;
    reason: string;
    input: string;
  } | null;
  reportId: string | null;
  error: string | null;
  startedAt: number | null;
}

const idle: RunState = {
  target: null,
  running: false,
  status: "",
  narration: "",
  parts: [],
  inputTokens: 0,
  outputTokens: 0,
  approval: null,
  reportId: null,
  error: null,
  startedAt: null,
};

type Action =
  | { type: "begin"; target: Target }
  | { type: "event"; event: TeardownEvent }
  | { type: "fail"; message: string };

function reduce(state: RunState, action: Action): RunState {
  if (action.type === "begin")
    return {
      ...idle,
      target: action.target,
      running: true,
      status: "Starting",
      startedAt: Date.now(),
    };
  if (action.type === "fail")
    return { ...state, running: false, error: action.message };
  const e = action.event;
  switch (e.type) {
    case "status":
      return { ...state, status: e.text };
    case "turn":
      return { ...state, narration: "" };
    case "text":
      return { ...state, narration: state.narration + e.delta };
    case "usage":
      return {
        ...state,
        inputTokens: e.inputTokens,
        outputTokens: e.outputTokens,
      };
    case "approval":
      return {
        ...state,
        approval: {
          requestId: e.requestId,
          tool: e.tool,
          reason: e.reason,
          input: e.input,
        },
      };
    case "tool": {
      const existing = state.parts.find((p) => p.id === e.id);
      const parts = existing
        ? state.parts.map((p) => (p.id === e.id ? { ...p, state: e.state } : p))
        : [
            ...state.parts,
            {
              n: state.parts.length + 1,
              id: e.id,
              name: e.name,
              state: e.state,
              summary: e.summary,
            },
          ];
      const approval =
        state.approval && e.state !== "waiting" ? null : state.approval;
      return {
        ...state,
        parts,
        approval,
        status: e.state === "running" ? "Taking it apart" : state.status,
      };
    }
    case "done":
      return {
        ...state,
        running: false,
        reportId: e.reportId,
        approval: null,
        status: "Report ready",
      };
    case "error":
      return { ...state, running: false, error: e.message, approval: null };
  }
}

export function App() {
  const [screen, setScreen] = useState<Screen>("find");
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [run, dispatch] = useReducer(reduce, idle);
  const [openReport, setOpenReport] = useState<string | null>(null);

  useEffect(() => {
    void api.settings.get().then(setSettings);
    return api.teardown.onEvent((event) => dispatch({ type: "event", event }));
  }, []);

  const start = useCallback(async (target: Target) => {
    dispatch({ type: "begin", target });
    setScreen("run");
    try {
      await api.teardown.start(target);
    } catch (error) {
      dispatch({ type: "fail", message: errorText(error) });
    }
  }, []);

  const showReport = useCallback((id: string) => {
    setOpenReport(id);
    setScreen("library");
  }, []);

  const nav: { id: Screen; label: string; hint?: string }[] = [
    { id: "find", label: "Find an app" },
    { id: "run", label: "Teardown", hint: run.running ? "running" : undefined },
    { id: "library", label: "Reports" },
    {
      id: "setup",
      label: "Setup",
      hint: settings && !settings.hasApiKey ? "key needed" : undefined,
    },
  ];

  return (
    <div className="shell">
      <aside className="rail">
        <div className="mark">
          <span className="mark-word">Teardown</span>
          <span className="mark-by">JINALOX Studios</span>
        </div>
        <nav>
          {nav.map((item) => (
            <button
              key={item.id}
              className={`rail-link${screen === item.id ? " is-on" : ""}`}
              onClick={() => setScreen(item.id)}
              aria-current={screen === item.id ? "page" : undefined}
            >
              {item.label}
              {item.hint && (
                <span
                  className={`rail-hint${item.hint === "running" ? " is-live" : ""}`}
                >
                  {item.hint}
                </span>
              )}
            </button>
          ))}
        </nav>
        <p className="rail-foot">Runs on this PC. Built on REA (MIT).</p>
      </aside>
      <main className="stage">
        {screen === "find" && (
          <FindScreen
            settings={settings}
            busy={run.running}
            onStart={start}
            onSetup={() => setScreen("setup")}
          />
        )}
        {screen === "run" && (
          <RunScreen
            run={run}
            onFind={() => setScreen("find")}
            onOpenReport={showReport}
          />
        )}
        {screen === "library" && (
          <LibraryScreen openId={openReport} onOpen={setOpenReport} />
        )}
        {screen === "setup" && (
          <SetupScreen settings={settings} onChange={setSettings} />
        )}
      </main>
    </div>
  );
}
