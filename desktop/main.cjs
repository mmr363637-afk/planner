// ===== برنامه‌ریز مطالعه — پوسته‌ی دسکتاپ ویندوز (Electron) =====
// خروجی وب اپ (پوشه‌ی app کنار همین فایل، که در CI با `vite build --outDir desktop/app`
// ساخته می‌شود) از روی پروتکل اختصاصی app:// سرو می‌شود تا مسیرهای مطلقِ روت
// (base: "./") و Service Worker/IndexedDB مثل اجرای مرورگری کار کنند.
// داده‌های کاربر داخل پروفایل Electron (userData) می‌مانند — با بقیه‌ی نسخه‌ها یکی نیستند؛
// برای انتقال داده بین دستگاه‌ها مثل همیشه از پشتیبان JSON/QR/سینک ابری استفاده کن.

const { app, BrowserWindow, protocol, net } = require("electron");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const APP_DIR = path.join(__dirname, "app");
const INDEX_FILE = path.join(APP_DIR, "index.html");

// ⚠️ امضای درستِ API آرایه می‌گیرد: [{ scheme, privileges }]
// شکلِ رشته‌ایِ قبلی در اجرای واقعی کرش می‌داد:
// «Argument must be an array of custom schemes» (خطای گزارش‌شده در EXE نصب‌شده)
protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".gz": "application/gzip",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".txt": "text/plain; charset=utf-8",
};

function serveAppRequest(request) {
  let pathname = "/";
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    pathname = "/";
  }
  if (!pathname || pathname === "/") pathname = "/index.html";
  const filePath = path.normalize(path.join(APP_DIR, pathname));
  // جلوگیری از خروج از پوشه‌ی app با مسیرهایی مثل ..
  const inside = filePath === APP_DIR || filePath.startsWith(APP_DIR + path.sep);
  const target = inside && fs.existsSync(filePath) && fs.statSync(filePath).isFile()
    ? filePath
    : null;
  if (!target) {
    // مسیر بدون پسوند یا ناموجود ← برگرد به index (رفتار SPA)؛ فایلِ دارای پسوندِ ناموجود 404 می‌شود
    if (/\.[a-z0-9]{2,5}$/i.test(pathname) && pathname !== "/index.html") {
      return new Response("Not Found", { status: 404 });
    }
    return net.fetch(pathToFileURL(INDEX_FILE).toString());
  }
  const ext = path.extname(target).toLowerCase();
  return net.fetch(pathToFileURL(target).toString(), {
    headers: { "Content-Type": MIME[ext] || "application/octet-stream" },
  });
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 840,
    minWidth: 360,
    minHeight: 540,
    backgroundColor: "#0f172a",
    autoHideMenuBar: true,
    title: "برنامه‌ریز مطالعه",
    icon: path.join(APP_DIR, "icon-512.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadURL("app://planner/index.html");
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// فقط یک نمونه از اپ باز باشد؛ اجرای دوم، پنجره‌ی اول را جلو بیاورد
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle("app", serveAppRequest);
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
