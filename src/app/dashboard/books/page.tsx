import { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { BooksManager } from "@/components/books/BooksManager";
import type { BookWithGenre, BookStatusCounts } from "@/lib/types/book";
import type { Genre } from "@/lib/types/genre";

export const metadata: Metadata = {
  title: "Books Catalogue · Manuscript Admin",
  description: "Manage your catalogue and control which books readers can discover.",
};

export const dynamic = "force-dynamic";

export default async function BooksPage() {
  // Ensure the user is an authorized administrator
  await requireAdmin();

  let initialBooks: BookWithGenre[] = [];
  let initialTotalCount = 0;
  const initialCounts: BookStatusCounts = {
    total: 0,
    published: 0,
    draft: 0,
    unpublished: 0,
  };
  let initialGenres: Genre[] = [];
  let initialError: string | null = null;

  try {
    const supabase = await createClient();

    // 1. Fetch all genres for filter dropdown
    const { data: genresData, error: genresError } = await supabase
      .from("genres")
      .select("id, name, slug, created_at")
      .order("name", { ascending: true });

    if (!genresError && genresData) {
      initialGenres = genresData.map((g) => ({
        id: g.id,
        name: g.name,
        slug: g.slug,
        created_at: g.created_at,
      }));
    }

    // 2. Fetch counts for total and each publication status
    const { data: statusRows, error: statusError } = await supabase
      .from("books")
      .select("publication_status");

    if (!statusError && statusRows) {
      initialCounts.total = statusRows.length;
      for (const row of statusRows) {
        if (row.publication_status === "published") initialCounts.published++;
        else if (row.publication_status === "draft") initialCounts.draft++;
        else if (row.publication_status === "unpublished") initialCounts.unpublished++;
      }
    }

    // 3. Fetch initial first page of books (10 items, sorted by updated_at descending)
    const { data: booksData, count, error: booksError } = await supabase
      .from("books")
      .select(
        "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)",
        { count: "exact" }
      )
      .order("updated_at", { ascending: false })
      .range(0, 9);

    if (booksError) {
      console.error("[BooksPage] Failed to fetch books:", booksError.message);
      initialError = "Could not load books from the database. Please try again.";
    } else if (booksData) {
      type RawBookJoin = {
        id: string;
        title: string;
        author_name: string;
        short_description: string | null;
        cover_path: string | null;
        epub_path: string | null;
        language: string | null;
        genre_id: string | null;
        publication_status: "draft" | "published" | "unpublished";
        created_at: string;
        updated_at: string;
        published_at: string | null;
        genre:
          | { id: string; name: string; slug: string }
          | { id: string; name: string; slug: string }[]
          | null;
      };

      initialBooks = (booksData as unknown as RawBookJoin[]).map((item) => ({
        id: item.id,
        title: item.title,
        author_name: item.author_name,
        short_description: item.short_description,
        cover_path: item.cover_path,
        epub_path: item.epub_path,
        language: item.language,
        genre_id: item.genre_id,
        publication_status: item.publication_status,
        created_at: item.created_at,
        updated_at: item.updated_at,
        published_at: item.published_at,
        genre: Array.isArray(item.genre) ? item.genre[0] ?? null : item.genre ?? null,
      }));
      initialTotalCount = count ?? 0;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database connection failed";
    console.error("[BooksPage] Unexpected error during data fetch:", message);
    initialError = "Failed to communicate with Supabase. Please verify connection.";
  }

  return (
    <BooksManager
      initialBooks={initialBooks}
      initialCounts={initialCounts}
      initialTotalCount={initialTotalCount}
      initialGenres={initialGenres}
      initialError={initialError}
    />
  );
}
