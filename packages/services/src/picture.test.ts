import { beforeEach, describe, expect, test, vi } from "vitest";
import { picture as pictureData } from "data";
import { publishRealtime } from "queue";
import { jpegSize, pictureService } from "./picture.js";

/** Just the headers: an APP0 block, then the frame header with the size. */
function jpeg(width: number, height: number, padding = 0): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0, 4, 1, 2,
    0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0,
    ...new Array<number>(padding).fill(0),
  ]);
}

describe("jpegSize", () => {
  test("reads the size after other blocks", () => {
    expect(jpegSize(jpeg(320, 200))).toEqual({ width: 320, height: 200 });
  });

  test("is null for anything else, cut-off files included", () => {
    expect(jpegSize(new TextEncoder().encode("<svg onload='alert(1)'></svg>"))).toBeNull();
    expect(jpegSize(new Uint8Array())).toBeNull();
    expect(jpegSize(jpeg(320, 320).slice(0, 12))).toBeNull();
  });
});

describe("pictureService.set", () => {
  beforeEach(() => {
    vi.mocked(pictureData.set).mockReset().mockResolvedValue("pic1");
  });

  test("saves a small JPEG", async () => {
    const bytes = jpeg(320, 320);
    expect(await pictureService.set("u1", new Blob([bytes]))).toEqual({ success: true, data: "pic1" });
    expect(pictureData.set).toHaveBeenCalledWith("u1", bytes);
  });

  test.each([
    ["not a JPEG", new Blob(["<svg/>"], { type: "image/jpeg" })],
    ["too many pixels", new Blob([jpeg(9000, 9000)])],
    ["no pixels", new Blob([jpeg(0, 320)])],
    ["too many bytes", new Blob([jpeg(512, 512, 500_000)])],
  ])("refuses a file: %s", async (_, file) => {
    expect(await pictureService.set("u1", file)).toMatchObject({ success: false, status: 400 });
    expect(pictureData.set).not.toHaveBeenCalled();
  });
});

describe("announcing a change", () => {
  const change = { type: "picture_changed", userId: "u1" };

  beforeEach(() => {
    vi.mocked(pictureData.set).mockReset().mockResolvedValue("pic1");
    vi.mocked(pictureData.getViewerIds).mockReset().mockResolvedValue(["u1", "u2"]);
    vi.mocked(publishRealtime).mockReset().mockResolvedValue(undefined);
  });

  test("tells everyone who may see it about a new or removed picture", async () => {
    await pictureService.set("u1", new Blob([jpeg(320, 320)]));
    await pictureService.remove("u1");
    expect(vi.mocked(publishRealtime).mock.calls).toEqual([
      [["u1", "u2"], change],
      [["u1", "u2"], change],
    ]);
  });

  test("still saves when the announcement fails", async () => {
    vi.mocked(publishRealtime).mockRejectedValue(new Error("down"));
    expect(await pictureService.set("u1", new Blob([jpeg(320, 320)]))).toEqual({ success: true, data: "pic1" });
  });
});
