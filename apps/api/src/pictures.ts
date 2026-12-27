import type { Hono } from "hono";
import { auth } from "auth";
import { pictureService } from "services";

/** Profile pictures for `<img>` tags. Only people who are signed in can see them. */
export function mountPictures(app: Hono) {
  app.get("/api/pictures/:id", async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user) return c.json({ error: "Unauthorized" }, 401);
    const data = await pictureService.getData(c.req.param("id"));
    if (!data) return c.json({ error: "Picture not found" }, 404, { "Cache-Control": "no-store" });
    return c.body(data as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      // A new picture has a new id. Private: a shared cache would skip the session check.
      "Cache-Control": "private, max-age=31536000, immutable",
    });
  });
}
