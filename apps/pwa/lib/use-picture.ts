import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { queryKeys, unwrap } from "@/lib/queries";

/** The server's limit for one request. */
const MAX_IDS = 200;

type Waiting = { resolve: (pictureId: string | null) => void; reject: (error: unknown) => void };
let waiting = new Map<string, Waiting[]>();

/** The id of someone's picture. Everyone asked for in the same moment goes in one request. */
export function fetchPictureId(userId: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    if (waiting.size === 0) setTimeout(() => void sendWaiting(), 10);
    waiting.set(userId, [...(waiting.get(userId) ?? []), { resolve, reject }]);
  });
}

async function sendWaiting() {
  const batch = [...waiting];
  waiting = new Map();
  for (let i = 0; i < batch.length; i += MAX_IDS) {
    const part = batch.slice(i, i + MAX_IDS);
    try {
      const { pictures } = unwrap(await api.profile.pictures(part.map(([id]) => id)));
      for (const [id, people] of part) people.forEach((p) => p.resolve(pictures[id] ?? null));
    } catch (error) {
      for (const [, people] of part) people.forEach((p) => p.reject(error));
    }
  }
}

export const pictureUrl = (pictureId: string) => `/api/pictures/${pictureId}`;

/** Null while loading, without a picture, or signed out: pictures need a session. */
export function usePictureId(userId: string | null): string | null {
  const { data: session } = authClient.useSession();
  const { data } = useQuery({
    queryKey: queryKeys.picture(userId ?? ""),
    queryFn: () => fetchPictureId(userId!),
    enabled: !!userId && !!session?.user,
  });
  return data ?? null;
}

/** Sets or removes your own picture. Returns what went wrong, if anything. */
export function useSavePicture(userId: string) {
  const queryClient = useQueryClient();
  return async (picture: Blob | null): Promise<string | null> => {
    const result = picture
      ? await api.profile.setPicture(picture)
      : await api.profile.removePicture();
    if (!result.success) return result.error;
    const queryKey = queryKeys.picture(userId);
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, "pictureId" in result ? result.pictureId : null);
    return null;
  };
}
