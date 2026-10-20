import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ImagePlus, LogOut, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { ImmichPicker, ImmichSettings, useImmichStatus } from "@/components/immich";

export const Route = createFileRoute("/_authenticated/journal")({
  head: () => ({
    meta: [
      { title: "My Journal — Keepsake" },
      { name: "description", content: "Your private collection of photo memories." },
      { property: "og:title", content: "My Journal — Keepsake" },
      { property: "og:description", content: "Your private collection of photo memories." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Journal,
});

type Entry = {
  id: string;
  title: string;
  body: string;
  photo_path: string;
  memory_date: string;
  url: string | null | undefined;
};

async function fetchEntries(): Promise<Entry[]> {
  const { data, error } = await supabase
    .from("entries")
    .select("id,title,body,photo_path,memory_date")
    .order("memory_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (!data.length) return [];
  const { data: signed } = await supabase.storage
    .from("memories")
    .createSignedUrls(data.map((e) => e.photo_path), 60 * 60);
  return data.map((e, i) => ({ ...e, url: signed?.[i]?.signedUrl }));
}

function Journal() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: entries = [], isLoading } = useQuery({ queryKey: ["entries"], queryFn: fetchEntries });

  const del = useMutation({
    mutationFn: async (e: Entry) => {
      await supabase.storage.from("memories").remove([e.photo_path]);
      const { error } = await supabase.from("entries").delete().eq("id", e.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entries"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const [view, setView] = useState<"all" | "calendar">("all");
  const [selected, setSelected] = useState<Date | undefined>();
  const [month, setMonth] = useState<Date>(() => new Date());
  const toDate = (s: string) => new Date(s + "T00:00");
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const memoryDates = entries.map((e) => toDate(e.memory_date));
  const calendarEntries = entries.filter((e) =>
    selected ? e.memory_date === ymd(selected) : e.memory_date.slice(0, 7) === ymd(month).slice(0, 7),
  );

  const renderCard = (e: Entry) => (
    <article key={e.id} className="group mb-8 break-inside-avoid bg-card p-3 pb-5 shadow-polaroid">
      {e.url && <img src={e.url} alt={e.title || "Memory"} className="w-full object-cover" loading="lazy" />}
      <div className="px-1 pt-4">
        <div className="flex items-start justify-between gap-2">
          <time className="text-xs uppercase tracking-widest text-muted-foreground">
            {toDate(e.memory_date).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
          </time>
          <button
            onClick={() => confirm("Delete this memory?") && del.mutate(e)}
            className="text-muted-foreground opacity-0 transition hover:text-destructive group-hover:opacity-100"
            aria-label="Delete memory"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
        {e.title && <h3 className="mt-1 text-xl">{e.title}</h3>}
        {e.body && <p className="mt-2 whitespace-pre-wrap leading-relaxed text-card-foreground">{e.body}</p>}
      </div>
    </article>
  );

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="mx-auto max-w-5xl px-6 pb-24">
      <header className="flex items-center justify-between py-8">
        <span className="font-serif text-3xl italic text-primary">Keepsake</span>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
          <Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out">
            <LogOut />
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <h1 className="text-4xl">My memories</h1>
          <p className="mt-1 text-muted-foreground">
            {entries.length} {entries.length === 1 ? "entry" : "entries"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ImmichSettings />
          <NewEntry userId={user.id} />
        </div>
      </div>

      {isLoading ? (
        <p className="py-20 text-center text-muted-foreground">Loading…</p>
      ) : entries.length === 0 ? (
        <div className="py-24 text-center">
          <h2 className="text-2xl italic">Your first page is waiting.</h2>
          <p className="mt-2 text-muted-foreground">Add a photo and write something about it.</p>
        </div>
      ) : (
        <>
          <div className="mt-6 inline-flex rounded-md border border-border bg-card p-1">
            {(["all", "calendar"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded px-4 py-1.5 text-sm capitalize transition ${view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {v === "all" ? "All memories" : "Calendar"}
              </button>
            ))}
          </div>
          {view === "calendar" ? (
            <div className="mt-8 grid gap-10 md:grid-cols-[auto_1fr]">
              <div className="self-start bg-card p-3 shadow-polaroid">
                <Calendar
                  mode="single"
                  selected={selected}
                  onSelect={setSelected}
                  month={month}
                  onMonthChange={setMonth}
                  modifiers={{ memory: memoryDates }}
                  modifiersClassNames={{ memory: "font-bold text-primary underline decoration-2 underline-offset-4" }}
                />
                <p className="px-2 pb-1 text-xs text-muted-foreground">Underlined days have memories.</p>
              </div>
              <div>
                <h2 className="text-2xl">
                  {selected
                    ? selected.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
                    : month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                </h2>
                {selected && (
                  <button className="mt-1 text-sm text-primary hover:underline" onClick={() => setSelected(undefined)}>
                    Show whole month
                  </button>
                )}
                {calendarEntries.length === 0 ? (
                  <p className="mt-6 text-muted-foreground">No memories recorded {selected ? "on this day" : "this month"}.</p>
                ) : (
                  <div className="mt-6 columns-1 gap-8 lg:columns-2">{calendarEntries.map(renderCard)}</div>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-10 columns-1 gap-8 sm:columns-2 lg:columns-3">{entries.map(renderCard)}</div>
          )}
        </>
      )}
    </div>
  );
}

function NewEntry({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { data: immich } = useImmichStatus();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<"upload" | "immich">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [immichPath, setImmichPath] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  function reset() {
    setFile(null);
    setImmichPath(null);
    setPreview(null);
    setSource("upload");
    setTitle("");
    setBody("");
    setDate(new Date().toISOString().slice(0, 10));
  }

  const save = useMutation({
    mutationFn: async () => {
      let path = immichPath;
      if (!path) {
        if (!file) throw new Error("Please choose a photo");
        const ext = file.name.split(".").pop() || "jpg";
        path = `${userId}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("memories").upload(path, file, { contentType: file.type });
        if (up.error) throw up.error;
      }
      const { error } = await supabase
        .from("entries")
        .insert({ user_id: userId, title, body, photo_path: path, memory_date: date });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Memory saved");
      qc.invalidateQueries({ queryKey: ["entries"] });
      reset();
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const hasPhoto = !!file || !!immichPath;

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild>
        <Button size="lg"><ImagePlus /> New memory</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal">A new memory</DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
          {immich?.connected && !hasPhoto && (
            <div className="inline-flex rounded-md border border-border p-1">
              {(["upload", "immich"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSource(v)}
                  className={`rounded px-3 py-1 text-sm transition ${source === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {v === "upload" ? "Upload" : "From Immich"}
                </button>
              ))}
            </div>
          )}
          {source === "immich" && !hasPhoto ? (
            <ImmichPicker
              onPicked={(p) => {
                setImmichPath(p.path);
                setPreview(p.thumb);
                if (p.date) setDate(p.date);
              }}
            />
          ) : (
            <label className="flex aspect-[4/3] cursor-pointer items-center justify-center overflow-hidden rounded-md border-2 border-dashed border-border bg-muted">
              {preview ? (
                <img src={preview} alt="Preview" className="h-full w-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-2 text-muted-foreground">
                  <ImagePlus className="size-8" /> Choose a photo
                </span>
              )}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setImmichPath(null);
                  setPreview(f ? URL.createObjectURL(f) : null);
                }}
              />
            </label>
          )}
          {hasPhoto && immichPath && (
            <button type="button" className="text-sm text-primary hover:underline" onClick={() => { setImmichPath(null); setPreview(null); }}>
              Choose a different photo
            </button>
          )}
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="title">Title</Label>
              <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sunday at the lake" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="date">Date</Label>
              <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="body">What do you want to remember?</Label>
            <Textarea id="body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={save.isPending || !hasPhoto}>
            {save.isPending ? "Saving…" : "Save memory"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
