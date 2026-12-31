import { afterEach, describe, expect, it, vi } from "vitest";
import { appendFile } from "node:fs/promises";
import { POST } from "@/app/api/consultations/route";

vi.mock("node:fs/promises", () => ({ mkdir: vi.fn(), appendFile: vi.fn() }));

const draft = {
  name: "Test Engineer",
  email: "example@example.com",
  application: "Automotive",
  temperature: "120°C",
  requirements: "Retrofit a protective sleeve on an existing harness.",
  createdAt: new Date().toISOString(),
};

function submit(body: unknown) {
  return POST(new Request("http://localhost/api/consultations", {
    method: "POST",
    body: JSON.stringify(body),
  }));
}

describe("optional local inbox", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("rejects submissions when disabled and never writes an invalid draft", async () => {
    vi.stubEnv("LOCAL_INBOX", "false");
    expect((await submit(draft)).status).toBe(503);
    vi.stubEnv("LOCAL_INBOX", "true");
    expect((await submit({})).status).toBe(422);
    expect(appendFile).not.toHaveBeenCalled();
  });

  it("acknowledges the JSONL write only if it succeeded", async () => {
    vi.stubEnv("LOCAL_INBOX", "true");
    vi.mocked(appendFile).mockRejectedValueOnce(new Error("Read-only directory"));
    expect((await submit(draft)).status).toBe(500);
    const ok = await submit(draft);
    expect(ok.status).toBe(201);
    expect(await ok.json()).toEqual({ stored: true });
    expect(appendFile).toHaveBeenLastCalledWith(
      expect.stringMatching(/consultations\.jsonl$/),
      expect.stringContaining(draft.email),
      "utf8",
    );
  });
});
