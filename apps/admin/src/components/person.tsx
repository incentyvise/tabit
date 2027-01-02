import { Link } from "@tanstack/react-router";
import { faceUrl } from "design/face";
import { displayName } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PersonAvatar({
  id,
  pictureId,
  className,
}: {
  id: string;
  pictureId?: string | null;
  className?: string;
}) {
  return (
    <img
      src={pictureId ? `/api/pictures/${pictureId}` : faceUrl(id)}
      alt=""
      loading="lazy"
      className={cn("size-8 shrink-0 rounded-full object-cover", className)}
    />
  );
}

/** Name and face, leading to the person's page. Sits above a row's own link. */
export function PersonLink({
  id,
  name,
  pictureId,
  className,
}: {
  id: string | null;
  name: string | null;
  pictureId?: string | null;
  className?: string;
}) {
  if (!id) return <span className={className}>{name ?? "Unknown"}</span>;
  return (
    <Link
      to="/users/$userId"
      params={{ userId: id }}
      className={cn("relative z-10 inline-flex max-w-full items-center gap-2 align-middle hover:underline", className)}
    >
      <PersonAvatar id={id} pictureId={pictureId} className="size-5" />
      <span className="truncate">{name ?? "Unknown"}</span>
    </Link>
  );
}

export function PersonCell({
  user,
}: {
  user: { id: string; name: string | null; username: string | null; email: string; pictureId: string | null };
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PersonAvatar id={user.id} pictureId={user.pictureId} />
      <div className="min-w-0">
        <Link
          to="/users/$userId"
          params={{ userId: user.id }}
          className="row-link block max-w-56 truncate font-medium"
        >
          {displayName(user)}
        </Link>
        <div className="max-w-56 truncate text-xs text-muted-foreground">{user.email}</div>
      </div>
    </div>
  );
}
