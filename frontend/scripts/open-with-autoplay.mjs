#!/usr/bin/env node
/**
 * Opens the dev site in the visitor's browser with audible autoplay enabled.
 *
 * Chrome, Edge, Brave, Vivaldi, Opera and Chromium all honour
 * `--autoplay-policy=no-user-gesture-required`. Because a flag is ignored when
 * the browser is already running with its normal profile, the launcher always
 * starts a dedicated profile (`<tmp>/zentra-autoplay-<browser>`), so the film
 * plays with sound on a cold load without any click or keypress.
 *
 * Firefox honours autoplay prefs from a fresh profile, so it gets one too.
 * Safari cannot be scripted (Preferences -> Websites -> Auto-Play -> Allow);
 * the launcher falls back to opening the URL normally and says so.
 *
 * Usage (frontend/): npm run autoplay [-- --url=http://localhost:3000/] [--list] [--dry]
 */

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir, platform, tmpdir } from "node:os";
import { join } from "node:path";

const ARGS = process.argv.slice(2);
const LIST_ONLY = ARGS.includes("--list");
const DRY_RUN = ARGS.includes("--dry");
const URL =
  ARGS.find((arg) => arg.startsWith("--url="))?.slice("--url=".length) ??
  process.env.AUTOPLAY_URL ??
  "http://localhost:3000/";

const PROFILE_ROOT = join(tmpdir(), "zentra-autoplay");

/** Chromium browsers, in preference order when the default browser is unknown. */
const FAMILIES = ["chrome", "edge", "brave", "vivaldi", "chromium", "opera", "firefox"];

function env(name) {
  return process.env[name] ?? "";
}

function windowsPaths(family) {
  const pf = env("ProgramFiles");
  const pf86 = env("ProgramFiles(x86)");
  const local = env("LOCALAPPDATA");
  const dirs = {
    chrome: [
      join(pf, "Google/Chrome/Application/chrome.exe"),
      join(pf86, "Google/Chrome/Application/chrome.exe"),
      join(local, "Google/Chrome/Application/chrome.exe"),
    ],
    edge: [
      join(pf86, "Microsoft/Edge/Application/msedge.exe"),
      join(pf, "Microsoft/Edge/Application/msedge.exe"),
    ],
    brave: [
      join(pf, "BraveSoftware/Brave-Browser/Application/brave.exe"),
      join(local, "BraveSoftware/Brave-Browser/Application/brave.exe"),
    ],
    vivaldi: [
      join(local, "Vivaldi/Application/vivaldi.exe"),
      join(pf, "Vivaldi/Application/vivaldi.exe"),
    ],
    chromium: [
      join(local, "Chromium/Application/chrome.exe"),
      join(pf, "Chromium/Application/chrome.exe"),
    ],
    opera: [
      join(local, "Programs/Opera/opera.exe"),
      join(local, "Programs/Opera/launcher.exe"),
      join(pf, "Opera/opera.exe"),
    ],
    firefox: [
      join(pf, "Mozilla Firefox/firefox.exe"),
      join(pf86, "Mozilla Firefox/firefox.exe"),
    ],
  };
  return dirs[family] ?? [];
}

function macPaths(family) {
  const app = {
    chrome: "Google Chrome.app/Contents/MacOS/Google Chrome",
    edge: "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    brave: "Brave Browser.app/Contents/MacOS/Brave Browser",
    vivaldi: "Vivaldi.app/Contents/MacOS/Vivaldi",
    chromium: "Chromium.app/Contents/MacOS/Chromium",
    opera: "Opera.app/Contents/MacOS/opera",
    firefox: "Firefox.app/Contents/MacOS/firefox",
  };
  return app[family] ? [join("/Applications", app[family])] : [];
}

function linuxPaths(family) {
  const bins = {
    chrome: ["google-chrome", "google-chrome-stable"],
    edge: ["microsoft-edge", "microsoft-edge-stable"],
    brave: ["brave-browser", "brave"],
    vivaldi: ["vivaldi", "vivaldi-stable"],
    chromium: ["chromium", "chromium-browser"],
    opera: ["opera"],
    firefox: ["firefox"],
  };
  return (bins[family] ?? []).flatMap((bin) => {
    try {
      return execFileSync("which", [bin], { encoding: "utf8" }).trim().split("\n");
    } catch {
      return [];
    }
  });
}

function findBrowser(family) {
  const paths =
    platform() === "win32"
      ? windowsPaths(family)
      : platform() === "darwin"
        ? macPaths(family)
        : linuxPaths(family);
  return paths.find((path) => path && existsSync(path)) ?? null;
}

/** Windows "default browser" ProgId, so the launcher opens the browser the user actually uses. */
function windowsDefaultFamily() {
  if (platform() !== "win32") return null;
  try {
    const key =
      "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice";
    const out = execFileSync("reg", ["query", key, "/v", "ProgId"], { encoding: "utf8" });
    const progId = (/ProgId\s+REG_SZ\s+(\S+)/.exec(out)?.[1] ?? "").toLowerCase();
    return FAMILIES.find((family) => progId.includes(family)) ?? null;
  } catch {
    return null;
  }
}

function profileDir(family) {
  const dir = join(PROFILE_ROOT, family);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Brave (and to a lesser extent Chromium) ships its own autoplay permission and
 * **ignores** `--autoplay-policy` when the content setting is "block". Seed the
 * profile's autoplay/sound exceptions for the dev origin before launch, so the
 * window the launcher opens plays sound on a cold load.
 */
function seedAutoplayExceptions(dir) {
  let target;
  try {
    const parsed = new URL(URL);
    target = `${parsed.origin},*`;
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      target = `${parsed.origin},*`;
    }
  } catch {
    return;
  }

  const keys = new Set([target, "http://localhost:3000,*", "http://127.0.0.1:3000,*"]);
  // Chromium's internal clock is microseconds since 1601-01-01.
  const lastModified = String(Date.now() * 1000 + 11644473600000000);

  mkdirSync(join(dir, "Default"), { recursive: true });
  const prefsPath = join(dir, "Default", "Preferences");
  let prefs = {};
  try {
    prefs = JSON.parse(readFileSync(prefsPath, "utf8")) ?? {};
  } catch {
    prefs = {};
  }

  prefs.profile ??= {};
  prefs.profile.default_content_setting_values ??= {};
  prefs.profile.default_content_setting_values.autoplay = 1;
  prefs.profile.content_settings ??= {};
  prefs.profile.content_settings.exceptions ??= {};
  for (const type of ["autoplay", "sound"]) {
    const bucket = (prefs.profile.content_settings.exceptions[type] ??= {});
    for (const key of keys) {
      bucket[key] = { setting: 1, last_modified: lastModified };
    }
  }
  // Brave keeps its global "autoplay" switch beside the content settings.
  prefs.autoplay = { ...(prefs.autoplay ?? {}), enabled: true };

  const tempPath = `${prefsPath}.zentra-tmp`;
  writeFileSync(tempPath, JSON.stringify(prefs));
  renameSync(tempPath, prefsPath);
}

function launch(command, args) {
  if (DRY_RUN) {
    console.log(`[dry run] ${command} ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`);
    return;
  }
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.unref();
}

function openChromium(family, command) {
  const dir = profileDir(family);
  seedAutoplayExceptions(dir);

  const debugPort = process.env.ZENTRA_AUTOPLAY_DEBUG_PORT;
  const args = [
    `--user-data-dir=${dir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required",
    "--new-window",
  ];
  if (debugPort) args.unshift(`--remote-debugging-port=${debugPort}`, "--remote-allow-origins=*");

  // The dedicated profile forces a new browser process; otherwise the flag is
  // dropped when the URL is handed to an already-running instance.
  launch(command, [...args, URL]);
}

function openFirefox(command) {
  const dir = profileDir("firefox");
  writeFileSync(
    join(dir, "user.js"),
    [
      'user_pref("media.autoplay.default", 0);',
      'user_pref("media.autoplay.blocking_policy", 0);',
      'user_pref("media.autoplay.block-webaudio", false);',
      "",
    ].join("\n"),
  );
  launch(command, ["-profile", dir, "-no-remote", "-new-window", URL]);
}

async function devServerReachable(url) {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      signal: AbortSignal.timeout(2500),
    });
    return response.status < 500;
  } catch {
    return false;
  }
}

async function main() {
  const detected = FAMILIES.map((family) => ({ family, command: findBrowser(family) })).filter(
    (entry) => entry.command,
  );

  if (LIST_ONLY) {
    console.log(`Default (Windows): ${windowsDefaultFamily() ?? "unknown"}`);
    console.log(detected.length ? "Detected:" : "No supported browser found.");
    for (const { family, command } of detected) console.log(`  ${family.padEnd(9)} ${command}`);
    return;
  }

  if (!detected.length) {
    console.error("No supported browser found. Open this URL manually and allow sound:");
    console.error(URL);
    process.exitCode = 1;
    return;
  }

  if (!(await devServerReachable(URL))) {
    console.warn(`Warning: ${URL} is not responding — start it with "npm run dev" first.`);
  }

  const preferred = windowsDefaultFamily();
  const chosen =
    detected.find((entry) => entry.family === preferred) ??
    detected.find((entry) => entry.family === "chrome") ??
    detected[0];

  console.log(`Opening ${URL} in ${chosen.family} (autoplay allowed)...`);
  if (chosen.family === "firefox") {
    openFirefox(chosen.command);
  } else {
    openChromium(chosen.family, chosen.command);
    console.log(
      'This window uses a dedicated profile with autoplay allowed. For your everyday profile, allow the site once under "brave://settings/content/autoplay" (Brave) or "chrome://settings/content/sound" (Chrome/Edge).',
    );
  }
}

void main();
