export type Os = "ios" | "android" | "desktop";

export type PlatformInfo = {
  os: Os;
  /** Running as the installed app. */
  standalone: boolean;
  /** Embedded browser of another app (Instagram, Gmail…): can't install or get push. */
  inApp: boolean;
  /** iOS only: Safari, as opposed to Chrome/Firefox/Edge on iOS. */
  iosSafari: boolean;
  /** Safari major version on iOS (26 moved Share behind the ••• menu), else null. */
  safariVersion: number | null;
};

const IN_APP_TOKENS =
  /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|GSA\/|\bLine\/|Twitter|Snapchat|BytedanceWebview|musical_ly|TikTok|Pinterest|WhatsApp|MicroMessenger|Slack|; wv\)/;

export function parsePlatform(
  ua: string,
  opts: { maxTouchPoints: number; standalone: boolean },
): PlatformInfo {
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    // iPadOS 13+ Safari reports "Macintosh".
    (/Macintosh/.test(ua) && opts.maxTouchPoints > 1);
  const os: Os = isIos ? "ios" : /Android/.test(ua) ? "android" : "desktop";
  const { standalone } = opts;

  const otherIosBrowser = /CriOS|FxiOS|EdgiOS|OPT\//.test(ua);
  const inApp =
    !standalone &&
    os !== "desktop" &&
    // A bare WKWebView on iOS has no "Safari/" token.
    (IN_APP_TOKENS.test(ua) || (isIos && !/Safari\//.test(ua)));
  const iosSafari = isIos && !otherIosBrowser && !inApp;
  const version = iosSafari ? /Version\/(\d+)/.exec(ua)?.[1] : undefined;

  return {
    os,
    standalone,
    inApp,
    iosSafari,
    safariVersion: version ? Number(version) : null,
  };
}

export function getPlatform(): PlatformInfo {
  return parsePlatform(navigator.userAgent, {
    maxTouchPoints: navigator.maxTouchPoints,
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true,
  });
}

/** Short label for analytics: "ios", "android-app", "ios-inapp"… */
export function platformLabel(p: PlatformInfo): string {
  return p.os + (p.standalone ? "-app" : p.inApp ? "-inapp" : "");
}
