// Which REA tools the agent may call on its own, and which need a person's click.
//
// A teardown is static by default: it reads the target and never runs it,
// injects into it, or changes the phone it came from. These tools do one of
// those things, so each call waits for the user to approve it in the app.
// The list comes from REA's own annotations (destructive + open-world), minus
// session bookkeeping that only touches REA's in-memory state.

const NEEDS_APPROVAL: ReadonlyMap<string, string> = new Map([
  ["instrument_with_frida", "injects Frida into a running process"],
  ["load_frida_script", "runs a Frida script inside a process"],
  ["resume_frida_session", "resumes a process under Frida"],
  ["close_frida_session", "ends a Frida session"],
  ["observe_native_calls", "runs the app and traces its native calls"],
  ["annotate_native_function", "runs the app to annotate native functions"],
  ["capture_native_ui_scenario", "launches the app and drives its UI"],
  ["capture_process_scenario", "launches the app as a process"],
  ["capture_browser_scenario", "opens and drives a browser"],
  ["observe_web_execution", "runs web code in a browser"],
  ["capture_electron_scenario", "launches an Electron app"],
  ["push_adb_file", "copies a file onto your phone"],
  ["install_adb_package", "installs an app on your phone"],
  ["uninstall_adb_package", "uninstalls an app from your phone"],
  ["start_adb_app", "launches an app on your phone"],
  ["start_adb_activity", "opens a screen of an app on your phone"],
  ["stop_adb_app", "force-stops an app on your phone"],
  ["start_build_computer", "starts a build sandbox"],
  ["act_on_build_computer", "acts inside a build sandbox"],
  ["start_build_capture", "starts a build capture"],
  ["export_build_environment", "exports a build environment"],
  ["check_build_task", "runs a build task"],
  ["measure_build_task", "runs and measures a build task"],
  ["close_build_computer", "stops a build sandbox"],
  ["execute_rizin_command", "runs an arbitrary rizin command"],
  ["cutter_command", "runs an arbitrary Cutter command"],
  ["gdb_console", "runs an arbitrary debugger command"],
  ["start_gdb_session", "starts the target under a debugger"],
  ["close_gdb_session", "ends a debugger session"],
  ["start_rizin_debug_session", "starts the target under a debugger"],
  ["rizin_debug_command", "sends a debugger command"],
  ["close_rizin_debug_session", "ends a debugger session"],
]);

export type ToolDecision = { kind: "allow" } | { kind: "ask"; reason: string };

export function decideTool(name: string): ToolDecision {
  const reason = NEEDS_APPROVAL.get(name);
  return reason === undefined ? { kind: "allow" } : { kind: "ask", reason };
}

export function approvalToolNames(): string[] {
  return [...NEEDS_APPROVAL.keys()];
}
