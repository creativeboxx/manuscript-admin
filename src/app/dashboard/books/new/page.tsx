import { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { AddBookForm } from "@/components/books/AddBookForm";
import type { Genre } from "@/lib/types/genre";

export const metadata: Metadata = {
  title: "Add Book · Manuscript Admin",
  description: "Ingest and upload EPUB manuscripts and covers to private storage.",
};

export const dynamic = "force-dynamic";

export default async function NewBookPage() {
  await requireAdmin();

  let genres: Genre[] = [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("genres")
      .select("id, name, slug, created_at")
      .order("name", { ascending: true });

    if (!error && data) {
      genres = data as Genre[];
    }
  } catch (err) {
    console.error("[NewBookPage] Failed to fetch genres:", err);
  }

  return <AddBookForm genres={genres} />;
}
