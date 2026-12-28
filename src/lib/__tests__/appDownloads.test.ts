import { describe, expect, it } from "vitest";
import { formatDownloadSize, parseLatestRelease } from "../appDownloads";

const RELEASE_JSON = {
  tag_name: "v1.32.0",
  published_at: "2026-12-28T05:00:00Z",
  html_url: "https://github.com/mmr363637-afk/planner/releases/tag/v1.32.0",
  assets: [
    { name: "planner-1.32.0-capacitor-release.apk", size: 77_857_692, browser_download_url: "https://github.com/x/planner-1.32.0-capacitor-release.apk" },
    { name: "planner-1.32.0-capacitor-release.aab", size: 76_708_665, browser_download_url: "https://github.com/x/planner-1.32.0-capacitor-release.aab" },
    { name: "planner-1.32.0-windows-nsis.exe", size: 90_000_000, browser_download_url: "https://github.com/x/planner-1.32.0-windows-nsis.exe" },
    { name: "planner-1.32.0-windows-portable.exe", size: 85_000_000, browser_download_url: "https://github.com/x/planner-1.32.0-windows-portable.exe" },
    { name: "checksums.txt", size: 100, browser_download_url: "https://github.com/x/checksums.txt" },
  ],
};

describe("parseLatestRelease", () => {
  it("picks apk/aab/exe assets and prefers the portable exe", () => {
    const info = parseLatestRelease(RELEASE_JSON);
    expect(info?.version).toBe("1.32.0");
    expect(info?.apk?.name).toContain(".apk");
    expect(info?.aab?.name).toContain(".aab");
    expect(info?.exe?.name).toContain("portable");
    expect(info?.pageUrl).toContain("releases/tag/v1.32.0");
  });

  it("tolerates a release without exe (older releases)", () => {
    const info = parseLatestRelease({
      tag_name: "v1.31.0",
      assets: RELEASE_JSON.assets.filter((a) => !a.name.endsWith(".exe")),
    });
    expect(info?.version).toBe("1.31.0");
    expect(info?.exe).toBeNull();
    expect(info?.apk).not.toBeNull();
  });

  it("rejects malformed payloads and non-https asset urls", () => {
    expect(parseLatestRelease(null)).toBeNull();
    expect(parseLatestRelease({})).toBeNull();
    expect(parseLatestRelease("v1")).toBeNull();
    const info = parseLatestRelease({
      tag_name: "v9.9.9",
      assets: [{ name: "x.apk", size: 1, browser_download_url: "http://insecure.example/x.apk" }],
    });
    expect(info?.version).toBe("9.9.9");
    expect(info?.apk).toBeNull();
  });
});

describe("formatDownloadSize", () => {
  it("formats megabytes with Persian digits and hides unknown sizes", () => {
    expect(formatDownloadSize(76_708_665)).toContain("مگابایت");
    expect(formatDownloadSize(0)).toBe("");
  });
});
