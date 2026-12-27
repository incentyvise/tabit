import { beforeEach, expect, test, vi } from "vitest";

const pictures = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { profile: { pictures } } }));
vi.mock("@/lib/auth-client", () => ({ authClient: {} }));
const { fetchPictureId } = await import("./use-picture");

beforeEach(() => pictures.mockReset());

test("everyone asked for together goes in one request, once each", async () => {
  pictures.mockResolvedValue({ success: true, pictures: { ana: "p1" } });
  const found = await Promise.all(["ana", "bob", "ana"].map(fetchPictureId));
  expect(found).toEqual(["p1", null, "p1"]);
  expect(pictures.mock.calls).toEqual([[["ana", "bob"]]]);
});

test("more people than the server allows are split up", async () => {
  pictures.mockResolvedValue({ success: true, pictures: {} });
  await Promise.all(Array.from({ length: 201 }, (_, i) => fetchPictureId(`u${i}`)));
  expect(pictures.mock.calls.map(([ids]) => ids.length)).toEqual([200, 1]);
});

test("a failed request is an error, not “no picture”", async () => {
  pictures.mockResolvedValue({ success: false, error: "Offline" });
  await expect(fetchPictureId("ana")).rejects.toThrow("Offline");
});
