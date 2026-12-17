import { describe, expect, test } from "vitest";
import { parsePlatform, platformLabel } from "./platform";

const browser = { maxTouchPoints: 5, standalone: false };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

describe("parsePlatform", () => {
  test("iPhone Safari, with version", () => {
    expect(parsePlatform(`${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`, browser)).toEqual({
      os: "ios",
      standalone: false,
      inApp: false,
      iosSafari: true,
      safariVersion: 26,
    });
  });

  test("Chrome on iPhone is neither Safari nor in-app", () => {
    const p = parsePlatform(`${IPHONE} CriOS/140.0 Mobile/15E148 Safari/604.1`, browser);
    expect(p).toMatchObject({ os: "ios", iosSafari: false, inApp: false });
  });

  test("the installed iOS app has no Safari token but isn't in-app", () => {
    const p = parsePlatform(`${IPHONE} Mobile/15E148`, { ...browser, standalone: true });
    expect(p).toMatchObject({ os: "ios", inApp: false, standalone: true });
    expect(platformLabel(p)).toBe("ios-app");
  });

  test("in-app browsers", () => {
    for (const ua of [
      `${IPHONE} Mobile/15E148 Instagram 300.0`,
      `${IPHONE} Mobile/15E148`,
      `${IPHONE} GSA/300.0 Mobile/15E148 Safari/604.1`,
      ANDROID.replace("; K)", "; K; wv)"),
    ]) {
      expect(parsePlatform(ua, browser).inApp).toBe(true);
    }
  });

  test("iPad reports Macintosh with touch; a Mac does not", () => {
    expect(parsePlatform(MAC, browser).os).toBe("ios");
    expect(parsePlatform(MAC, { ...browser, maxTouchPoints: 0 }).os).toBe("desktop");
  });

  test("Android Chrome", () => {
    expect(parsePlatform(ANDROID, browser)).toMatchObject({ os: "android", inApp: false });
  });
});
