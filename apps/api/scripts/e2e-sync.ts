/**
 * End-to-end check of the sync API against a running stack:
 *
 *   dynamic client registration → email-OTP sign-in → authorize → consent →
 *   token → PUT /webhooks/subscription → add an expense → receive the signed
 *   ping on a local server → get_changes / get_tab_ledger →
 *   disconnect the app → confirm silence and a rejected token.
 *
 * Needs api (:3001) and workers running against the same Postgres and Redis,
 * outside production. See docs/sync-api.md ("Running the end-to-end script").
 *
 *   API_URL=http://localhost:3001 DATABASE_URL=postgres://… \
 *     pnpm --filter api exec tsx scripts/e2e-sync.ts
 */
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { verifyWebhookSignature } from "services";

const API = (process.env.API_URL ?? "http://localhost:3001").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required (to read the sign-in code and to revoke).");

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`);
  if (!ok) failed++;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const psql = (sql: string) =>
  execFileSync("psql", [DATABASE_URL, "-tAq", "-c", sql], { encoding: "utf8" }).trim();
const b64url = (b: Buffer) => b.toString("base64url");

async function json(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// --- local receiver -------------------------------------------------------
type Ping = { headers: Record<string, string | string[] | undefined>; body: string; at: number };
const pings: Ping[] = [];
const receiver = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString("utf8");
    let challenge: string | null = null;
    try {
      const e = JSON.parse(body) as { type?: string; challenge?: string };
      if (e.type === "verification" && e.challenge) challenge = e.challenge;
    } catch {
      // not JSON
    }
    // Ownership check: echo the challenge. Verification requests are not pings.
    if (!challenge) pings.push({ headers: req.headers, body, at: Date.now() });
    res.statusCode = 200;
    res.setHeader("content-type", "application/json");
    res.end(challenge ? JSON.stringify({ challenge }) : '"ok"');
  });
});
await new Promise<void>((r) => receiver.listen(0, "127.0.0.1", r));
const receiverPort = (receiver.address() as AddressInfo).port;
const hookUrl = `http://127.0.0.1:${receiverPort}/hook`;
const redirectUri = `http://127.0.0.1:${receiverPort}/callback`;

async function waitForPing(after: number, ms = 20_000): Promise<Ping | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const p = pings.find((x) => x.at >= after && x.body.includes('"tab.changed"'));
    if (p) return p;
    await sleep(200);
  }
  return null;
}

try {
  // 1. Discovery
  const prm = await json(await fetch(`${API}/.well-known/oauth-protected-resource/mcp`));
  check("protected-resource metadata", prm.resource === `${API}/mcp` && prm.scopes_supported.includes("tab:read"), prm);
  const asmeta = await json(await fetch(`${API}/.well-known/oauth-authorization-server/api/auth`));
  check("authorization-server metadata", !!asmeta.registration_endpoint && !!asmeta.token_endpoint, asmeta);

  // 2. Dynamic client registration
  const reg = await json(
    await fetch(asmeta.registration_endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "E2E budgeting app",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: "tab:read tab:write offline_access",
      }),
    }),
  );
  check("dynamic client registration", typeof reg.client_id === "string", reg);
  const clientId: string = reg.client_id;

  // 3. Sign in with an email code (the code is logged by the API; read it from the verification table)
  const email = `e2e-${Date.now()}@example.com`;
  const send = await fetch(`${API}/api/auth/email-otp/send-verification-otp`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: API },
    body: JSON.stringify({ email, type: "sign-in" }),
  });
  check("OTP requested", send.ok, await json(send));
  await sleep(500);
  const stored = psql(`select value from verification where identifier = 'sign-in-otp-${email}' order by "createdAt" desc limit 1`);
  const otp = stored.split(":")[0]!;
  const signIn = await fetch(`${API}/api/auth/sign-in/email-otp`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: API },
    body: JSON.stringify({ email, otp }),
  });
  const cookies = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  check("signed in", signIn.ok && cookies.length > 0, await json(signIn));
  const userId = psql(`select id from "user" where email = '${email}'`);

  // 4. Authorize (PKCE) → consent → code
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const state = b64url(randomBytes(8));
  const authUrl = new URL(asmeta.authorization_endpoint);
  for (const [k, v] of Object.entries({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "tab:read tab:write offline_access",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: prm.resource,
  })) authUrl.searchParams.set(k, v);
  const authRes = await fetch(authUrl, { headers: { cookie: cookies }, redirect: "manual" });
  // The API answers with { redirect: true, url } (or a 302) pointing at the PWA consent page.
  const authBody = authRes.headers.get("location") ? null : await json(authRes);
  const consentLoc: string = authRes.headers.get("location") ?? authBody?.url ?? "";
  const consentUrl = new URL(consentLoc, API);
  const params = consentUrl.searchParams;
  const signed = new Set(params.getAll("ba_param"));
  const oauthQuery = new URLSearchParams();
  for (const [k, v] of params.entries()) if (k === "sig" || k === "ba_param" || signed.has(k)) oauthQuery.append(k, v);
  check("authorize redirects to consent", consentUrl.pathname.includes("consent"), consentLoc);
  const consent = await json(
    await fetch(`${API}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cookies, origin: API },
      body: JSON.stringify({ accept: true, oauth_query: oauthQuery.toString() }),
    }),
  );
  const code = new URL(consent.url).searchParams.get("code");
  check("consent grants a code", !!code, consent);

  // 5. Token
  const tokenRes = await json(
    await fetch(asmeta.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code!,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: verifier,
        resource: prm.resource,
      }),
    }),
  );
  const token: string = tokenRes.access_token;
  check("token issued", typeof token === "string", tokenRes);
  const auth = { authorization: `Bearer ${token}` };

  // MCP helper (stateless Streamable HTTP)
  let rpcId = 0;
  async function tool(name: string, args: Record<string, unknown>) {
    const res = await fetch(`${API}/mcp`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } }),
    });
    const text = await res.text();
    const dataLine = text.startsWith("event:") || text.includes("\ndata:") ? text.split("\n").find((l) => l.startsWith("data:"))?.slice(5) : text;
    const msg = JSON.parse(dataLine ?? "{}");
    return { status: res.status, result: msg.result, error: msg.error };
  }

  // 6. Webhook subscription
  const put = await fetch(`${API}/webhooks/subscription`, {
    method: "PUT",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ url: hookUrl }),
  });
  const sub = await json(put);
  check("PUT /webhooks/subscription creates it and returns the secret once", put.status === 201 && typeof sub.secret === "string", sub);
  const again = await json(
    await fetch(`${API}/webhooks/subscription`, {
      method: "PUT",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ url: hookUrl }),
    }),
  );
  check("PUT is idempotent and does not repeat the secret", again.id === sub.id && again.secret === undefined, again);
  const got = await json(await fetch(`${API}/webhooks/subscription`, { headers: auth }));
  check("GET shows status, never the secret", got.status === "active" && got.secret === undefined, got);
  const test = await json(await fetch(`${API}/webhooks/subscription/test`, { method: "POST", headers: auth }));
  check("test ping delivered", test.delivered === true, test);
  const testPing = pings.find((p) => p.body.includes('"ping"'));
  check("test ping is signed correctly", !!testPing && verifyWebhookSignature(sub.secret, String(testPing.headers["tab-signature"]), testPing.body));

  // 7. Start from now, then add an expense
  const start = await tool("get_changes", {});
  const startCursor = start.result?.structuredContent?.nextCursor;
  check("get_changes without a cursor returns a start position", typeof startCursor === "string" && start.result.structuredContent.changes.length === 0, start);
  const created = await tool("create_tab", { name: "E2E trip", currency: "INR" });
  const tabId = created.result?.structuredContent?.tabId ?? JSON.parse(created.result.content[0].text.split("\n")[1]).tabId;
  check("tab created via MCP", typeof tabId === "string", created);
  const ph = await tool("add_placeholder", { tab: tabId, name: "Sam" });
  check("placeholder added via MCP", !ph.result?.isError, ph);
  await sleep(2_500); // let the placeholder-era pings settle
  pings.length = 0;
  const before = Date.now();
  const added = await tool("create_expense", { tab: tabId, description: "Coffee", amount: 100 });
  check("expense created via MCP", !added.result?.isError, added);

  // 8. The signed ping
  const ping = await waitForPing(before);
  check("received a tab.changed ping", !!ping);
  if (ping) {
    const body = JSON.parse(ping.body);
    check("ping carries only ids and a cursor", Object.keys(body).sort().join() === "cursor,id,occurredAt,tabId,type" && body.tabId === tabId, body);
    check(
      "ping signature verifies with the PUT secret",
      verifyWebhookSignature(sub.secret, String(ping.headers["tab-signature"]), ping.body),
    );
    check("event and delivery id headers present", !!ping.headers["tab-event-id"] && !!ping.headers["tab-delivery-id"]);
  }

  // 9. Pull what changed
  const changes = await tool("get_changes", { cursor: startCursor });
  const sc = changes.result?.structuredContent;
  const expenseChange = sc?.changes?.find((c: { entityType: string }) => c.entityType === "expense");
  check("get_changes delivers the new expense with my share", expenseChange?.state === "present" && expenseChange.item.description === "Coffee" && expenseChange.item.myShare === "50.00", sc);
  check("get_changes reports the current balance", sc?.balances?.[tabId] === "50.00", sc?.balances);
  const ledger = await tool("get_tab_ledger", { tabId, from: "2000-01-01" });
  const lc = ledger.result?.structuredContent;
  check("get_tab_ledger lists it with a cursor and balanceAsOf", lc?.items?.length === 1 && !!lc.cursor && lc.balance === "50.00" && lc.balanceAsOf?.amount === "0.00", lc);
  const breakdown = await tool("get_expense_breakdown", { expenseId: expenseChange.entityId });
  check("get_expense_breakdown shares sum to the total", breakdown.result?.structuredContent?.shares?.reduce((n: number, r: { amount: string }) => n + Number(r.amount), 0) === 100, breakdown.result?.structuredContent);
  const expired = await tool("get_changes", { cursor: "not-a-cursor" });
  check("a bad cursor is a coded error", expired.result?.isError === true && expired.result.structuredContent?.error?.code === "invalid_cursor", expired.result);

  // 10. Disconnect the app: silence, and the token stops working
  // The same call the PWA's Profile → Connected apps "Disconnect" button makes.
  const revoke = await fetch(`${API}/rpc/connectedApps/revoke`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies, origin: API },
    body: JSON.stringify({ json: { clientId } }),
  });
  check("user disconnects the app", revoke.ok, await json(revoke));
  check(
    "subscription is gone with it",
    psql(`select count(*) from webhook_subscription where "userId" = '${userId}'`) === "0",
  );
  pings.length = 0;
  const afterDisconnect = Date.now();
  const rejected = await fetch(`${API}/mcp`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/call", params: { name: "get_changes", arguments: {} } }),
  });
  check("token is rejected after disconnect", rejected.status === 401, rejected.status);
  const webhookRejected = await fetch(`${API}/webhooks/subscription`, { headers: auth });
  check("webhook endpoint rejects the token too", webhookRejected.status === 401 || webhookRejected.status === 403, webhookRejected.status);
  // A change by someone else in the same tab would still ping; here simply write one and watch.
  psql(
    `insert into change_log ("tabId","entityType","entityId","op") values ('${tabId}','tab','${tabId}','upsert')`,
  );
  const late = await waitForPing(afterDisconnect, 20_000);
  check("no pings after disconnect (waited 20s, past the sweeper)", late === null, late?.body);
} finally {
  receiver.close();
}

console.log(failed === 0 ? "\nAll checks passed." : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
