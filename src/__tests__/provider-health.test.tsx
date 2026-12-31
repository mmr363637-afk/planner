// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ProviderHealthCard from "../components/ProviderHealthCard";
import { aiProviderPreset, type AiProviderPreset } from "../lib/aiProviders";

function stubFetch() {
  return vi.fn((url: string) => {
    if (String(url).includes("aihorde")) return Promise.reject(new TypeError("Failed to fetch"));
    if (String(url).includes("kilo")) return Promise.resolve(new Response("quota", { status: 429 }));
    return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 }));
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", stubFetch());
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe("🧪 سنجشِ سرویس‌های رایگان", () => {
  it("تا زدنِ دکمه هیچ درخواستی نمی‌رود (تنظیمات نباید پس‌زمینه‌ای درخواست بزند)", () => {
    render(<ProviderHealthCard onPick={() => {}} />);
    expect(screen.getByText(/کدام سرویسِ رایگان همین حالا کار می‌کند/)).toBeTruthy();
    expect((globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });

  it("نتیجهٔ هر قالب را با ✅/❌ و دلیل نشان می‌دهد و سریع‌ترین را پیشنهاد می‌کند", async () => {
    const picked: AiProviderPreset[] = [];
    render(<ProviderHealthCard onPick={(preset) => picked.push(preset)} />);
    fireEvent.click(screen.getByText("🧪 سنجشِ همه"));
    expect(await screen.findByText(/سالم/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText(/✅|❌/).length).toBeGreaterThanOrEqual(3));
    expect(screen.getByText(/۴۲۹/)).toBeTruthy();
    // انتخابِ سریع‌ترین قالب، همان قالبِ سالم را به فرم می‌دهد
    fireEvent.click(screen.getByText(/استفاده از سریع‌ترین/));
    expect(picked).toHaveLength(1);
    expect(picked[0].keyless).toBe(true);
    expect(aiProviderPreset(picked[0].id)).not.toBeNull();
  });
});
