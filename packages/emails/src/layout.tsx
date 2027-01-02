import type { ReactNode } from "react";
import { Body, Container, Head, Html, Img, Preview, Section } from "react-email";
import { dark, fontFamily, light, radius } from "./theme.js";

/** Inline styles are the light theme; mail apps that support it switch to this. */
const darkStyles = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
.page { background-color: ${light.background}; }
@media (prefers-color-scheme: dark) {
  .page { background-color: ${dark.background} !important; }
  .card { background-color: ${dark.card} !important; }
  .strong { color: ${dark.foreground} !important; }
  .soft { color: ${dark.soft} !important; }
  .line { border-color: ${dark.border} !important; }
}
`;

/**
 * The frame every email shares. The logo is the app icon because it has its own
 * background: Gmail's dark mode recolours the page but not images, so a
 * transparent logo could disappear. With images blocked, the alt text shows.
 */
export function Layout({
  logoUrl,
  title,
  preview,
  children,
}: {
  logoUrl: string;
  title: string;
  preview: string;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head>
        <title>{title}</title>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style dangerouslySetInnerHTML={{ __html: darkStyles }} />
      </Head>
      {/* Body copies its background to a cell the dark styles can't reach, so a Section has it. */}
      <Body className="page" style={{ margin: 0, fontFamily }}>
        <Preview useTitleTag={false}>{preview}</Preview>
        <Section className="page" style={{ backgroundColor: light.background }}>
          <Container style={{ maxWidth: 480, padding: "40px 16px" }}>
            <Img
              className="strong"
              src={logoUrl}
              alt="Tab"
              width={64}
              height={64}
              style={{
                margin: "0 0 20px",
                borderRadius: radius.logo,
                color: light.foreground,
                fontSize: 30,
                lineHeight: "64px",
                fontWeight: 800,
              }}
            />
            <Section
              className="card"
              style={{ backgroundColor: light.card, borderRadius: radius.card, padding: "32px 28px" }}
            >
              {children}
            </Section>
          </Container>
        </Section>
      </Body>
    </Html>
  );
}
