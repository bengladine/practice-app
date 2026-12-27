// The log of a public repo is public: no names, codes, e-mail addresses, file names or message text in it.
// Inputs are read from the event file, not from env: GitHub prints every env value of a step in the log.
import fs from "node:fs";

// a workflow input; when run by hand on a computer: the environment variable of the same name in capitals
export function input(name) {
  const f = process.env.GITHUB_EVENT_PATH;
  const v = f ? (JSON.parse(fs.readFileSync(f, "utf8")).inputs || {})[name] : process.env[name.toUpperCase()];
  return String(v || "");
}

// an unexpected error: only its type, code and the lines in our own code (a message can hold a path with a name or address)
export function safeErrors() {
  const stop = e => {
    const at = String((e && e.stack) || "").match(/[\w-]+\.mjs:\d+:\d+/g) || [];
    console.log(`Stopped by an error: ${(e && e.name) || "Error"} ${(e && (e.code || e.status)) ?? ""} at ${at.slice(0, 5).join(" < ") || "?"} (message left out: the log is public)`);
    process.exit(1);
  };
  process.on("uncaughtException", stop);
  process.on("unhandledRejection", stop);
}
