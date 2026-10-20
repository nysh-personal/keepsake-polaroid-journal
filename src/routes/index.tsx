import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Keepsake — A private photo journal" },
      { name: "description", content: "Upload a photo, write what it meant, and keep your memories in one private place." },
      { property: "og:title", content: "Keepsake — A private photo journal" },
      { property: "og:description", content: "Upload a photo, write what it meant, and keep your memories in one private place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-6 text-center">
      <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">A private photo journal</p>
      <h1 className="mt-4 text-6xl leading-tight md:text-7xl">
        Keep the <em className="text-primary">moments</em> worth remembering.
      </h1>
      <p className="mt-6 max-w-md text-lg text-muted-foreground">
        Add a photo, write a few words about it, and come back to it whenever you like.
      </p>
      <Button asChild size="lg" className="mt-10">
        <Link to="/journal">Open my journal</Link>
      </Button>
    </main>
  );
}
