import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string };

function normalizeUrl(u: string) {
  const url = new URL(u.trim());
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Use an http(s) address");
  return url.origin + url.pathname.replace(/\/+$/, "").replace(/\/api$/, "");
}

async function getConn({ supabase, userId }: Ctx) {
  const { data, error } = await supabase
    .from("immich_connections")
    .select("server_url, api_key")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Immich is not connected");
  return data as { server_url: string; api_key: string };
}

async function immich(conn: { server_url: string; api_key: string }, path: string, init?: RequestInit) {
  const res = await fetch(conn.server_url + "/api" + path, {
    ...init,
    headers: { "x-api-key": conn.api_key, Accept: "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Immich responded ${res.status}: ${body.slice(0, 200)}`);
  }
  return res;
}

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const getImmichStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("immich_connections")
      .select("server_url")
      .eq("user_id", context.userId)
      .maybeSingle();
    return { connected: !!data, serverUrl: data?.server_url ?? null };
  });

export const saveImmichConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { serverUrl: string; apiKey: string }) => {
    if (!input.serverUrl || !input.apiKey) throw new Error("Address and API key are required");
    return { serverUrl: normalizeUrl(input.serverUrl), apiKey: input.apiKey.trim() };
  })
  .handler(async ({ data, context }) => {
    const conn = { server_url: data.serverUrl, api_key: data.apiKey };
    let me: { name?: string; email?: string };
    try {
      me = await (await immich(conn, "/users/me")).json();
    } catch (e) {
      throw new Error(`Couldn't reach Immich with these details. ${(e as Error).message}`);
    }
    const { error } = await context.supabase
      .from("immich_connections")
      .upsert({ user_id: context.userId, ...conn, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return { name: me.name ?? me.email ?? "" };
  });

export const disconnectImmich = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await context.supabase.from("immich_connections").delete().eq("user_id", context.userId);
    return { ok: true };
  });

export const listImmichPhotos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { page: number }) => ({ page: Math.max(1, Math.floor(input.page || 1)) }))
  .handler(async ({ data, context }) => {
    const conn = await getConn(context);
    const res = await immich(conn, "/search/metadata", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: data.page, size: 24, type: "IMAGE", order: "desc" }),
    });
    const json = (await res.json()) as {
      assets: { items: { id: string; fileCreatedAt?: string; localDateTime?: string }[]; nextPage: string | null };
    };
    const items = await Promise.all(
      json.assets.items.map(async (a) => {
        try {
          const t = await immich(conn, `/assets/${a.id}/thumbnail?size=thumbnail`, { headers: { Accept: "image/*" } });
          const type = t.headers.get("content-type") ?? "image/webp";
          return { id: a.id, date: (a.localDateTime ?? a.fileCreatedAt ?? "").slice(0, 10), thumb: `data:${type};base64,${toBase64(await t.arrayBuffer())}` };
        } catch {
          return null;
        }
      }),
    );
    return { items: items.filter((i): i is NonNullable<typeof i> => !!i), nextPage: json.assets.nextPage ? data.page + 1 : null };
  });

export const importImmichPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { assetId: string }) => {
    if (!/^[0-9a-f-]{36}$/i.test(input.assetId)) throw new Error("Invalid photo");
    return input;
  })
  .handler(async ({ data, context }) => {
    const conn = await getConn(context);
    // "preview" is a large JPEG that browsers can always display (originals may be HEIC/RAW).
    const res = await immich(conn, `/assets/${data.assetId}/thumbnail?size=preview`, { headers: { Accept: "image/*" } });
    const type = res.headers.get("content-type") ?? "image/jpeg";
    const ext = type.includes("webp") ? "webp" : "jpg";
    const path = `${context.userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await context.supabase.storage
      .from("memories")
      .upload(path, new Uint8Array(await res.arrayBuffer()), { contentType: type });
    if (error) throw new Error(error.message);
    return { path };
  });
