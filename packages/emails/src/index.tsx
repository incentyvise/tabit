import { render } from "@react-email/render";
import { CodeEmail, codeEmailCopy, type CodeEmailProps } from "./code-email.js";

export type { CodeEmailProps };

export type RenderedEmail = { subject: string; html: string; text: string };

export async function renderCodeEmail(props: CodeEmailProps): Promise<RenderedEmail> {
  const { subject, intro, expiry, ignore } = codeEmailCopy(props);
  return {
    subject,
    html: await render(<CodeEmail {...props} />),
    text: `${intro}\n\n${props.code}\n\n${expiry}\n\n${ignore}`,
  };
}
