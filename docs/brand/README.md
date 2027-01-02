# Brand files

The logo is "Tab." set in [Asap Condensed](https://fonts.google.com/specimen/Asap+Condensed) ExtraBold (SIL Open Font License 1.1), a font used only for the logo. The letters are outlines, so no font is needed to use them. The dot is `#5070ff`, except on the brand blue `#5e6ad2`, where the whole logo is white.

| File | Use |
| --- | --- |
| `wordmark.svg`, `wordmark-white.svg` | The logo, for light and dark backgrounds |
| `mark.svg`, `mark-white.svg` | "T.", for sizes too small to read the wordmark, such as the favicon, where the "T" is centred |
| `icon.svg` | The app icon, on `#0a0a0a`. The word "Tab" is centred and the dot hangs next to it; splash screens do the same |

Emails use the app's `icon-192x192.png`. If the logo changes, also update the PNG and ICO files in `apps/{web,pwa,admin}/public` (including `apps/pwa/public/splash_screens`), `packages/design/src/wordmark.ts` and the share images (`apps/{web,pwa}/public/opengraph.png`, `apps/web/public/blog/why-tab.png`).

Colours, fonts, buttons and faces are in [`packages/design`](../../packages/design/README.md).
