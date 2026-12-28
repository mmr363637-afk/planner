import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, readFileSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

/**
 * نگهبانِ کرشِ زمان‌اجرای EXE: `protocol.registerSchemesAsPrivileged` در Electron
 * آرایه می‌گیرد؛ اگر رشته/آبجکتِ تکی پاس داده شود، اپ هنگام بالا آمدن با
 * «Argument must be an array of custom schemes» می‌میرد (باگ واقعیِ گزارش‌شده
 * از نسخه‌ی نصب‌شده). این تست خودِ main.cjs واقعی را با یک require کنترل‌شده
 * اجرا می‌کند که Electron موکِ وفادار به API دارد (همان خطا را پرتاب می‌کند).
 */

const electronFake = {
  registerSchemesAsPrivileged: vi.fn((schemes: unknown) => {
    if (!Array.isArray(schemes)) throw new Error("Argument must be an array of custom schemes");
  }),
  handle: vi.fn(),
  fetch: vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => ({ url, init, status: 200 })),
};

class BrowserWindowFake {
  static instances: BrowserWindowFake[] = [];
  loadURL = vi.fn();
  on = vi.fn();
  isMinimized = () => false;
  focus = vi.fn();
  restore = vi.fn();
  constructor(public opts: Record<string, unknown>) {
    BrowserWindowFake.instances.push(this);
  }
  static getAllWindows = () => BrowserWindowFake.instances;
}

const appFake = {
  requestSingleInstanceLock: () => true,
  on: vi.fn(),
  quit: vi.fn(),
  whenReady: () => Promise.resolve(),
};

const MAIN_PATH = resolve(process.cwd(), "desktop/main.cjs");
const APP_DIR = join(dirname(MAIN_PATH), "app");
const ASSETS_DIR = join(APP_DIR, "assets");
const FIXTURE = join(ASSETS_DIR, "desktop-main-test.js");
let createdAppDir = false;
let createdAssetsDir = false;

beforeAll(() => {
  createdAppDir = !existsSync(APP_DIR);
  createdAssetsDir = !existsSync(ASSETS_DIR);
  mkdirSync(ASSETS_DIR, { recursive: true });
  writeFileSync(FIXTURE, "export {};\n");
});

afterAll(() => {
  rmSync(FIXTURE, { force: true });
  if (createdAssetsDir) try { rmdirSync(ASSETS_DIR); } catch { /* پر بود، دستش نزن */ }
  if (createdAppDir) try { rmdirSync(APP_DIR); } catch { /* پر بود، دستش نزن */ }
});

/** اجرای واقعیِ بدنه‌ی main.cjs با require کنترل‌شده (electron موک، بقیه واقعی) */
function loadMain() {
  const code = readFileSync(MAIN_PATH, "utf8");
  const realRequire = createRequire(MAIN_PATH);
  const fakeRequire = (id: string) => {
    if (id === "electron") {
      return {
        app: appFake,
        BrowserWindow: BrowserWindowFake,
        protocol: {
          registerSchemesAsPrivileged: electronFake.registerSchemesAsPrivileged,
          handle: electronFake.handle,
        },
        net: { fetch: electronFake.fetch },
      };
    }
    return realRequire(id);
  };
  const run = new Function("require", "module", "exports", "__dirname", "__filename", code);
  run(fakeRequire, { exports: {} }, {}, dirname(MAIN_PATH), MAIN_PATH);
}

type ServeHandler = (request: { url: string }) => Promise<{ status: number }> | { status: number };

describe("desktop/main.cjs — راه‌اندازی پوسته‌ی Electron", () => {
  it("بدون خطا بالا می‌آید و اسکیم app را به‌صورت آرایه‌ی privileged ثبت می‌کند", async () => {
    expect(() => loadMain()).not.toThrow();
    expect(electronFake.registerSchemesAsPrivileged).toHaveBeenCalledTimes(1);
    const schemes = electronFake.registerSchemesAsPrivileged.mock.calls[0][0] as {
      scheme: string;
      privileges: Record<string, boolean>;
    }[];
    expect(Array.isArray(schemes)).toBe(true);
    expect(schemes).toHaveLength(1);
    expect(schemes[0].scheme).toBe("app");
    expect(schemes[0].privileges).toMatchObject({ standard: true, secure: true, supportFetchAPI: true });

    // whenReady: هندلر پروتکل ثبت و پنجره ساخته می‌شود
    await vi.waitFor(() => expect(electronFake.handle).toHaveBeenCalledWith("app", expect.any(Function)));
    expect(BrowserWindowFake.instances).toHaveLength(1);
    expect(BrowserWindowFake.instances[0].loadURL).toHaveBeenCalledWith("app://planner/index.html");
  });

  it("هندلر فایل: مسیرِ فراری از پوشه‌ی app به فایلِ سیستم نمی‌رسد و 404 می‌شود", async () => {
    const handler = electronFake.handle.mock.calls[0][1] as ServeHandler;
    electronFake.fetch.mockClear();

    const escaped = handler({ url: "app://planner/../main.cjs" });
    const escapedResult = await escaped;
    expect(escapedResult.status).toBe(404);
    expect(electronFake.fetch).not.toHaveBeenCalled();

    const missing = await handler({ url: "app://planner/assets/nope.js" });
    expect(missing.status).toBe(404);

    const index = (await handler({ url: "app://planner/" })) as unknown as { url: string };
    expect(index.url).toContain("index.html");

    const js = (await handler({ url: "app://planner/assets/desktop-main-test.js" })) as unknown as {
      url: string;
      init?: { headers?: Record<string, string> };
    };
    expect(js.url).toContain("desktop-main-test.js");
    expect(js.init?.headers?.["Content-Type"]).toBe("text/javascript; charset=utf-8");
  });
});
