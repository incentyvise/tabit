# Design system

What the app (`apps/pwa`), the website (`apps/web`) and the admin (`apps/admin`) share. There is no build step: each app bundles the source.

| Import | What it is |
| --- | --- |
| `design/tokens.css` | Colours and corner radius as CSS variables. Dark is the default |
| `design/light.css` | The light palette, which only the admin uses. Import it after `tokens.css` |
| `design/theme.css` | Tailwind names for the tokens, such as `bg-card` and `text-soft` |
| `design/fonts.css` | Figtree (text) and Gabarito (headings and amounts), for the Vite apps |
| `design/button` | Class names for button variants and sizes |
| `design/face` | `faceUrl(seed)`, a person's face |
| `design/photo` | `samplePhotoUrl`, a made-up profile picture |
| `design/wordmark` | The logo's paths |

```css
@import "tailwindcss";
@import "design/tokens.css";
@import "design/theme.css";
```

## The look

- **Black page, rounded surfaces.** Cards are `bg-card` without a border. Big panels have 32px corners.
- **Colour has a meaning.** `primary` is you and the main action. Green (`positive-*`) is money you're owed, orange text on plum (`negative-*`) is money you owe or a limit, red (`danger-*`) deletes.
- **Yellow is for personality.** `sunny` comes from the faces and carries no meaning, so use it for one cheerful panel on a page and never for money. Text on it is `on-sunny` or `sunny-label`, and the button is `dark`.
- **On a coloured panel,** small text uses that colour's `-label` token and the main button is `white`.
- **Buttons are pills,** at least 44px high, one main button per screen.
- **People are faces.** Someone without an account gets their initial in a dashed ring.
- **Expenses are messages:** yours on the right in `primary`, everyone else's on the left in `card`.

## Changing it

- A new colour goes in both `tokens.css` and `theme.css`.
- The website's share images can't read CSS variables, so `apps/web/src/lib/og.ts` repeats a few colours.
- Emails can't either, so `packages/emails/src/theme.ts` repeats a few from `tokens.css` and `light.css`. A test checks they match.
- A colour that has to differ on a light page also goes in `light.css`.
