import { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { getBookByIdAction } from "@/app/dashboard/books/actions";
import { BookEditor } from "@/components/books/BookEditor";
import styles from "@/app/dashboard/section.module.css";
import { BookOpen, ArrowLeft } from "lucide-react";
import type { Genre } from "@/lib/types/genre";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await props.params;
  const res = await getBookByIdAction(id);
  if (!res.success || !res.data) {
    return { title: "Book Not Found · Manuscript Admin" };
  }
  return {
    title: `${res.data.title} · Manuscript Admin`,
    description: `Manage metadata, assets, and publication status for "${res.data.title}".`,
  };
}

export default async function BookDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await props.params;
  const bookRes = await getBookByIdAction(id);

  if (!bookRes.success || !bookRes.data) {
    return (
      <div className={styles.container}>
        <div className={styles.stateContainer}>
          <div className={styles.stateIconWrapper}>
            <BookOpen size={30} />
          </div>
          <h2 className={styles.stateTitle}>Book Record Not Found</h2>
          <p className={styles.stateSubtitle}>
            The requested book record does not exist or may have been removed from the catalogue.
          </p>
          <div className={styles.stateActionGroup}>
            <Link href="/dashboard/books" className={styles.primaryBtn}>
              <ArrowLeft size={15} />
              <span>Return to Books Catalogue</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Fetch available genres for taxonomy selection
  let genres: Genre[] = [];
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("genres")
      .select("id, name, slug, created_at")
      .order("name", { ascending: true });
    if (data) genres = data as Genre[];
  } catch (err) {
    console.error("[BookDetailPage] Failed to fetch genres:", err);
  }

  return (
    <BookEditor
      initialBook={bookRes.data}
      initialSignedCoverUrl={bookRes.signedCoverUrl || null}
      genres={genres}
    />
  );
}
