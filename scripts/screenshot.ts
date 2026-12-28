// Takes screenshots of every built page, light and dark, narrow and wide, without a server:
//   npm run build && npm run screenshot
// It drives an installed Chrome or Edge over a pipe, so nothing listens on a port.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "astro/zod";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const output = fileURLToPath(new URL("../screenshots", import.meta.url));
const themes = ["light", "dark"];
const widths = [320, 1280];
const timeoutSeconds = 120;

const messageSchema = z.object({
  error: z.object({ message: z.string() }).optional(),
  id: z.number().optional(),
  method: z.string().optional(),
  result: z.unknown().optional(),
});

function findBrowser(): string {
  const { LOCALAPPDATA, PROGRAMFILES, "PROGRAMFILES(X86)": x86 } = process.env;
  const candidates =
    process.platform === "win32"
      ? [PROGRAMFILES, x86, LOCALAPPDATA]
          .filter((folder) => folder !== undefined)
          .flatMap((folder) => [
            join(folder, "Google/Chrome/Application/chrome.exe"),
            join(folder, "Microsoft/Edge/Application/msedge.exe"),
          ])
      : ["/usr/bin/google-chrome", "/usr/bin/microsoft-edge"];
  const browser = candidates.find((path) => existsSync(path));
  if (!browser) {
    throw new Error(
      `Found no Chrome or Edge. Looked for:\n${candidates.join("\n")}`,
    );
  }
  return browser;
}

/** Copies the built Site to a folder, with root links changed to work from file://. Returns its pages. */
async function copySite(site: string): Promise<string[]> {
  await cp(dist, site, { recursive: true });
  const files = await readdir(site, { recursive: true });
  const pages = files.filter((file) => file.endsWith(".html"));
  for (const page of pages) {
    const html = await readFile(join(site, page), "utf8");
    await writeFile(
      join(site, page),
      html.replace(/(href|src)="\/(?!\/)/g, `$1="${pathToFileURL(site)}/`),
    );
  }
  return pages;
}

/** Sends DevTools commands to the browser, and waits for its events. */
function connect(toBrowser: Writable, fromBrowser: Readable) {
  const replies = new Map<number, PromiseWithResolvers<unknown>>();
  const events = new Map<string, () => void>();
  let lastId = 0;
  let buffer = "";
  // A broken pipe means the browser stopped, which the caller watches for.
  toBrowser.on("error", () => {});
  fromBrowser.setEncoding("utf8").on("data", (chunk: string) => {
    const messages = (buffer + chunk).split("\0");
    buffer = messages.pop() ?? "";
    for (const text of messages) {
      const message = messageSchema.parse(JSON.parse(text));
      if (message.method) {
        events.get(message.method)?.();
      }
      const reply = replies.get(message.id ?? 0);
      if (message.error) {
        reply?.reject(new Error(message.error.message));
      } else {
        reply?.resolve(message.result);
      }
    }
  });
  return {
    nextEvent: (method: string) =>
      new Promise<void>((resolve) => {
        events.set(method, resolve);
      }),
    send: (method: string, params: object = {}, sessionId?: string) => {
      const id = ++lastId;
      const reply = Promise.withResolvers<unknown>();
      replies.set(id, reply);
      toBrowser.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
      return reply.promise;
    },
  };
}

async function takeScreenshots(
  { nextEvent, send }: ReturnType<typeof connect>,
  site: string,
  pages: string[],
) {
  const { targetId } = z
    .object({ targetId: z.string() })
    .parse(await send("Target.createTarget", { url: "about:blank" }));
  const { sessionId } = z
    .object({ sessionId: z.string() })
    .parse(await send("Target.attachToTarget", { flatten: true, targetId }));
  const sendToPage = (method: string, params?: object) =>
    send(method, params, sessionId);
  await sendToPage("Page.enable");
  for (const page of pages) {
    const name =
      page.replace(/[\\/]?(index)?\.html$/, "").replace(/[\\/]/g, "-") ||
      "home";
    for (const theme of themes) {
      for (const width of widths) {
        await sendToPage("Emulation.setEmulatedMedia", {
          features: [{ name: "prefers-color-scheme", value: theme }],
        });
        await sendToPage("Emulation.setDeviceMetricsOverride", {
          deviceScaleFactor: 1,
          height: 800,
          mobile: false,
          width,
        });
        const loaded = nextEvent("Page.loadEventFired");
        const url = pathToFileURL(join(site, page)).href;
        await sendToPage("Page.navigate", { url });
        await loaded;
        await sendToPage("Runtime.evaluate", {
          awaitPromise: true,
          expression: "document.fonts.ready.then(() => {})",
        });
        // The whole page. One that overflows sideways gives an image wider than asked for.
        const { cssContentSize } = z
          .object({ cssContentSize: z.looseObject({}) })
          .parse(await sendToPage("Page.getLayoutMetrics"));
        const { data } = z.object({ data: z.string() }).parse(
          await sendToPage("Page.captureScreenshot", {
            captureBeyondViewport: true,
            clip: { ...cssContentSize, scale: 1 },
          }),
        );
        const file = join(output, `${name}-${theme}-${width}.png`);
        await writeFile(file, data, "base64");
        console.log(file);
      }
    }
  }
}

if (import.meta.main) {
  if (!existsSync(dist)) {
    throw new Error("There is no dist folder. Run `npm run build` first.");
  }
  const executable = findBrowser();
  const temporary = await mkdtemp(join(tmpdir(), "screenshot-"));
  try {
    const site = join(temporary, "site");
    const pages = await copySite(site);
    await rm(output, { force: true, recursive: true });
    await mkdir(output);
    const browser = spawn(
      executable,
      [
        "--headless=new",
        "--allow-file-access-from-files",
        "--hide-scrollbars",
        "--no-first-run",
        "--remote-debugging-pipe",
        `--user-data-dir=${join(temporary, "profile")}`,
      ],
      {
        killSignal: "SIGKILL",
        stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
        timeout: timeoutSeconds * 1000,
      },
    );
    // A crash of this script skips the cleanup below, and must not leave the browser running.
    process.once("exit", () => browser.kill("SIGKILL"));
    const exited = once(browser, "exit");
    const devTools = connect(
      browser.stdio[3] as Writable,
      browser.stdio[4] as Readable,
    );
    try {
      await Promise.race([
        takeScreenshots(devTools, site, pages),
        exited.then(() => {
          throw new Error(
            `The browser stopped early, or took over ${timeoutSeconds} seconds.`,
          );
        }),
      ]);
    } finally {
      browser.kill("SIGKILL");
      await exited;
    }
  } finally {
    await rm(temporary, { force: true, maxRetries: 10, recursive: true });
  }
}
