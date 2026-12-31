import { Heading, Hr, Section, Text } from "react-email";
import { Layout } from "./layout.js";
import { brand, light, radius } from "./theme.js";

export type CodeEmailProps = {
  appName: string;
  code: string;
  purpose: "sign-in" | "email-verification";
  expiresInMinutes: number;
};

export function codeEmailCopy({ appName, code, purpose, expiresInMinutes }: CodeEmailProps) {
  const signIn = purpose === "sign-in";
  return {
    subject: `${signIn ? "Sign in to" : "Verify your email for"} ${appName}: ${code}`,
    title: `${signIn ? "Sign in to" : "Verify your email for"} ${appName}`,
    heading: signIn ? "Your sign-in code" : "Verify your email",
    intro: signIn
      ? `Enter this code to sign in to ${appName}.`
      : `Enter this code to verify your email for ${appName}.`,
    expiry: `This code expires in ${expiresInMinutes} minutes.`,
    ignore: "Didn't ask for this? You can ignore this email. Don't share the code with anyone.",
  };
}

export function CodeEmail(props: CodeEmailProps) {
  const copy = codeEmailCopy(props);
  const soft = { margin: 0, color: light.soft, fontSize: 16, lineHeight: "24px" };
  return (
    <Layout
      appName={props.appName}
      title={copy.title}
      preview={copy.expiry}
    >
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
