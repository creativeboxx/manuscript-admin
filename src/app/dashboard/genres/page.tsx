import { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { GenresManager } from "@/components/genres/GenresManager";
import type { Genre } from "@/lib/types/genre";

export const metadata: Metadata = {
  title: "Genres Management · Manuscript Admin",
  description: "Organize your catalogue taxonomy and categories so readers can discover their next book.",
};

export const dynamic = "force-dynamic";

export default async function GenresPage() {
  // Ensure the user is an authorized administrator
  await requireAdmin();

  let initialGenres: Genre[] = [];
  let initialError: string | null = null;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("genres")
      .select("id, name, slug, created_at, books(count)")
      .order("name", { ascending: true });

    if (error) {
      console.error("[GenresPage] Failed to fetch genres:", error.message);
      initialError = "Could not load genres from the database. Please try again.";
    } else {
      type RawRow = {
        id: string;
        name: string;
        slug: string;
        created_at: string;
        books?: { count: number }[] | null;
      };

      initialGenres = ((data as unknown as RawRow[]) || []).map((item) => ({
        id: item.id,
        name: item.name,
        slug: item.slug,
        created_at: item.created_at,
        book_count: item.books?.[0]?.count ?? 0,
      }));
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database connection failed";
    console.error("[GenresPage] Unexpected error during data fetch:", message);
    initialError = "Failed to communicate with Supabase. Please verify connection.";
  }

  return (
    <GenresManager
      initialGenres={initialGenres}
      initialError={initialError}
    />
  );
}
