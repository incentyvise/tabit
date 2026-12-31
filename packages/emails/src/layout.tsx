import type { ReactNode } from "react";
import { Body, Container, Head, Html, Preview, Section, Text } from "react-email";
import { brand, dark, fontFamily, light, radius } from "./theme.js";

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
 * The frame every email shares. The logo is text, not an image: it shows with
 * images blocked, and a self-hosted server gets its own APP_NAME.
 */
export function Layout({
  appName,
  title,
  preview,
  children,
}: {
  appName: string;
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
            <Text
              className="strong"
              style={{
                margin: "0 0 20px",
                padding: "0 8px",
                color: light.foreground,
                fontSize: 30,
                lineHeight: "36px",
                fontWeight: 800,
                letterSpacing: "-0.04em",
              }}
            >
              {appName}
              <span style={{ color: brand.dot }}>.</span>
            </Text>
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
