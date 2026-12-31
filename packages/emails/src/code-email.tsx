import { Heading, Hr, Section, Text } from "react-email";
import { Layout } from "./layout.js";
import { brand, light, radius } from "./theme.js";

export type CodeEmailProps = {
  /** An absolute URL to a PNG: mail apps don't show SVGs. */
  logoUrl: string;
  code: string;
  purpose: "sign-in" | "confirm-email-change" | "verify-new-email";
  expiresInMinutes: number;
};

const COPY = {
  "sign-in": {
    title: "Sign in to Tab",
    heading: "Your sign-in code",
    intro: "Enter this code to sign in to Tab.",
    ignore: "Didn't ask for this? You can ignore this email. Don't share the code with anyone.",
  },
  "confirm-email-change": {
    title: "Change your email for Tab",
    heading: "Confirm it's you",
    intro: "Enter this code to change the email of your Tab account. We'll then send a code to the new address.",
    ignore:
      "Didn't ask for this? Don't share the code with anyone. Your email stays the same without it.",
  },
  "verify-new-email": {
    title: "Verify your new email for Tab",
    heading: "Verify your new email",
    intro: "Enter this code to use this address for your Tab account.",
    ignore: "Didn't ask for this? You can ignore this email. Don't share the code with anyone.",
  },
};

export function codeEmailCopy({
  code,
  purpose,
  expiresInMinutes,
}: Omit<CodeEmailProps, "logoUrl">) {
  const copy = COPY[purpose];
  return {
    subject: `${copy.title}: ${code}`,
    title: copy.title,
    heading: copy.heading,
    intro: copy.intro,
    expiry: `This code expires in ${expiresInMinutes} minutes.`,
    ignore: copy.ignore,
  };
}

export function CodeEmail(props: CodeEmailProps) {
  const copy = codeEmailCopy(props);
  const soft = { margin: 0, color: light.soft, fontSize: 16, lineHeight: "24px" };
  return (
    <Layout logoUrl={props.logoUrl} title={copy.title} preview={copy.expiry}>
      <Heading
        as="h1"
        className="strong"
        style={{
          margin: "0 0 8px",
          color: light.foreground,
          fontSize: 26,
          lineHeight: "32px",
          fontWeight: 700,
          letterSpacing: "-0.02em",
        }}
      >
        {copy.heading}
      </Heading>
      <Text className="soft" style={soft}>
        {copy.intro}
      </Text>
      <Section
        style={{
          margin: "24px 0 16px",
          backgroundColor: brand.primary,
          borderRadius: radius.panel,
          textAlign: "center",
        }}
      >
        {/* Spaced with CSS, so the code still copies and autofills as one number. */}
        <Text
          style={{
            margin: 0,
            padding: "24px 0 24px 8px",
            color: brand["primary-foreground"],
            fontSize: 40,
            lineHeight: "48px",
            fontWeight: 700,
            letterSpacing: 8,
          }}
        >
          {props.code}
        </Text>
      </Section>
      <Text className="soft" style={soft}>
        {copy.expiry}
      </Text>
      <Hr className="line" style={{ margin: "24px 0", borderColor: light.border }} />
      <Text className="soft" style={{ ...soft, fontSize: 14, lineHeight: "20px" }}>
        {copy.ignore}
      </Text>
    </Layout>
  );
}
