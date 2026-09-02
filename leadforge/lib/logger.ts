/**
 * Lightweight structured logger.
 * JSON lines written to .data/logs.jsonl, one event per line.
 * In production, pipe to stdout (captured by Render) and optionally to a sink.
 */

type Level = "debug" | "info" | "warn" | "error";

const LOG_PATH = process.env.LEADFORGE_LOG_PATH; // optional, default to stdout
const LEVELS: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const MIN_LEVEL: number = LEVELS[(process.env.LOG_LEVEL as Level) || "info"] || 1;

let fs: any = null;
if (LOG_PATH) {
  try {
    fs = require("node:fs");
    const path = require("node:path");
    const dir = path.dirname(LOG_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch {}
}

function emit(level: Level, msg: string, fields?: Record<string, any>) {
  if (LEVELS[level] < MIN_LEVEL) return;
  const record = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...fields,
  };
  const line = JSON.stringify(record);
  if (process.env.NODE_ENV === "production" || process.env.LOG_TO_STDOUT === "true") {
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  } else {
    if (level === "error") console.error(`[${level}] ${msg}`, fields || "");
    else if (level === "warn") console.warn(`[${level}] ${msg}`, fields || "");
    else console.log(`[${level}] ${msg}`, fields || "");
  }
  if (fs && LOG_PATH) {
    try {
      fs.appendFileSync(LOG_PATH, line + "\n");
    } catch {}
  }
}

export const log = {
  debug: (msg: string, fields?: Record<string, any>) => emit("debug", msg, fields),
  info: (msg: string, fields?: Record<string, any>) => emit("info", msg, fields),
  warn: (msg: string, fields?: Record<string, any>) => emit("warn", msg, fields),
  error: (msg: string, fields?: Record<string, any>) => emit("error", msg, fields),
};

/**
 * Wrap a function to log its execution time + outcome.
 */
export async function instrument<T>(name: string, fn: () => Promise<T>, fields?: Record<string, any>): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    log.info(`${name} ok`, { ...fields, duration_ms: Date.now() - start });
    return result;
  } catch (err: any) {
    log.error(`${name} failed`, { ...fields, duration_ms: Date.now() - start, error: err.message, stack: err.stack });
    throw err;
  }
}
