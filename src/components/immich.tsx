import { useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Images, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  disconnectImmich,
  getImmichStatus,
  importImmichPhoto,
  listImmichPhotos,
  saveImmichConnection,
} from "@/lib/immich.functions";

export function useImmichStatus() {
  const fn = useServerFn(getImmichStatus);
  return useQuery({ queryKey: ["immich-status"], queryFn: () => fn() });
}

export function ImmichSettings() {
  const qc = useQueryClient();
  const { data: status } = useImmichStatus();
  const save = useServerFn(saveImmichConnection);
  const disconnect = useServerFn(disconnectImmich);
  const [open, setOpen] = useState(false);
  const [serverUrl, setServerUrl] = useState("");
  const [apiKey, setApiKey] = useState("");

  const connect = useMutation({
    mutationFn: () => save({ data: { serverUrl, apiKey } }),
    onSuccess: (r) => {
      toast.success(r.name ? `Connected to Immich as ${r.name}` : "Connected to Immich");
      setApiKey("");
      qc.invalidateQueries({ queryKey: ["immich-status"] });
      qc.removeQueries({ queryKey: ["immich-photos"] });
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: () => disconnect(),
    onSuccess: () => {
      toast.success("Immich disconnected");
      qc.invalidateQueries({ queryKey: ["immich-status"] });
      qc.removeQueries({ queryKey: ["immich-photos"] });
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Images /> {status?.connected ? "Immich connected" : "Connect Immich"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal">Immich</DialogTitle>
          <DialogDescription>Pick photos from your own Immich library when adding a memory.</DialogDescription>
        </DialogHeader>
        {status?.connected && (
          <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
            <span className="truncate">{status.serverUrl}</span>
            <Button variant="ghost" size="sm" onClick={() => remove.mutate()} disabled={remove.isPending}>
              Disconnect
            </Button>
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); connect.mutate(); }} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="immich-url">Server address</Label>
            <Input id="immich-url" type="url" required placeholder="https://photos.yourdomain.com" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="immich-key">API key</Label>
            <Input id="immich-key" type="password" required value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
            <p className="text-xs text-muted-foreground">In Immich: Account Settings → API Keys → New API Key.</p>
          </div>
          <Button type="submit" className="w-full" disabled={connect.isPending}>
            {connect.isPending ? "Checking…" : status?.connected ? "Update connection" : "Connect"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ImmichPicker({ onPicked }: { onPicked: (p: { path: string; thumb: string; date: string }) => void }) {
  const list = useServerFn(listImmichPhotos);
  const importFn = useServerFn(importImmichPhoto);
  const [picking, setPicking] = useState<string | null>(null);
  const q = useInfiniteQuery({
    queryKey: ["immich-photos"],
    queryFn: ({ pageParam }) => list({ data: { page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: (last) => last.nextPage,
  });

  async function pick(item: { id: string; thumb: string; date: string }) {
    setPicking(item.id);
    try {
      const { path } = await importFn({ data: { assetId: item.id } });
      onPicked({ path, thumb: item.thumb, date: item.date });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPicking(null);
    }
  }

  if (q.isLoading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading your Immich photos…</p>;
  if (q.error) return <p className="py-10 text-center text-sm text-destructive">{(q.error as Error).message}</p>;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div>
      <div className="grid max-h-80 grid-cols-4 gap-1.5 overflow-y-auto rounded-md">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            disabled={!!picking}
            onClick={() => pick(it)}
            className="relative aspect-square overflow-hidden rounded-sm bg-muted ring-primary transition hover:ring-2 disabled:opacity-60"
          >
            <img src={it.thumb} alt="" className="h-full w-full object-cover" />
            {picking === it.id && (
              <span className="absolute inset-0 flex items-center justify-center bg-background/60">
                <Loader2 className="size-5 animate-spin" />
              </span>
            )}
          </button>
        ))}
      </div>
      {q.hasNextPage && (
        <Button type="button" variant="ghost" size="sm" className="mt-2 w-full" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}
