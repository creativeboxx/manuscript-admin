"use server";

import { revalidatePath } from "next/cache";
import { getAdminAuth } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { generateSlug, isValidSlug } from "@/lib/utils/slug";
import type {
  Genre,
  GenreActionResponse,
  GenresListResponse,
} from "@/lib/types/genre";

/**
 * Server-side helper to verify administrative authorization.
 */
async function verifyServerAdmin() {
  const auth = await getAdminAuth();
  if (!auth.isAdmin || !auth.user) {
    return {
      authorized: false,
      error: "Unauthorized: Administrator privileges required to perform this action.",
    };
  }
  return { authorized: true, user: auth.user };
}

/**
 * Fetch all genres from Supabase, sorted alphabetically by name.
 * Also retrieves associated book count for each genre.
 */
export async function getGenresAction(): Promise<GenresListResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("genres")
      .select("id, name, slug, created_at, books(count)")
      .order("name", { ascending: true });

    if (error) {
      console.error("[getGenresAction] Supabase error:", error.message);
      return {
        success: false,
        error: "Failed to load genres from database. Please check connectivity.",
      };
    }

    type RawRow = {
      id: string;
      name: string;
      slug: string;
      created_at: string;
      books?: { count: number }[] | null;
    };

    const formattedGenres: Genre[] = ((data as unknown as RawRow[]) || []).map(
      (item) => ({
        id: item.id,
        name: item.name,
        slug: item.slug,
        created_at: item.created_at,
        book_count: item.books?.[0]?.count ?? 0,
      })
    );

    return {
      success: true,
      data: formattedGenres,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[getGenresAction] Unexpected error:", message);
    return {
      success: false,
      error: "An unexpected error occurred while loading genres.",
    };
  }
}

/**
 * Create a new genre with server-side validation and conflict checks.
 */
export async function createGenreAction(params: {
  name: string;
  slug: string;
}): Promise<GenreActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const name = (params.name || "").trim();
  const rawSlug = (params.slug || "").trim();
  const slug = generateSlug(rawSlug || name);

  // Field validation
  const fieldErrors: { name?: string; slug?: string } = {};

  if (!name) {
    fieldErrors.name = "Genre name is required.";
  } else if (name.length > 100) {
    fieldErrors.name = "Genre name cannot exceed 100 characters.";
  }

  if (!slug) {
    fieldErrors.slug = "Genre slug is required.";
  } else if (!isValidSlug(slug)) {
    fieldErrors.slug =
      "Slug must contain only lowercase letters, numbers, and hyphens (e.g. 'science-fiction').";
  } else if (slug.length > 100) {
    fieldErrors.slug = "Slug cannot exceed 100 characters.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { success: false, fieldErrors };
  }

  try {
    const supabase = await createClient();

    // Check for existing genre with identical name or slug
    const { data: existing, error: searchError } = await supabase
      .from("genres")
      .select("id, name, slug")
      .or(`name.ilike.${name},slug.eq.${slug}`)
      .limit(1);

    if (searchError) {
      console.warn("[createGenreAction] Conflict pre-check warning:", searchError.message);
    } else if (existing && existing.length > 0) {
      const match = existing[0];
      if (match.slug === slug) {
        return {
          success: false,
          fieldErrors: { slug: `A genre with the slug "${slug}" already exists.` },
        };
      }
      if (match.name.toLowerCase() === name.toLowerCase()) {
        return {
          success: false,
          fieldErrors: { name: `A genre named "${name}" already exists.` },
        };
      }
    }

    // Insert new genre
    const { data: inserted, error: insertError } = await supabase
      .from("genres")
      .insert({
        name,
        slug,
      })
      .select("id, name, slug, created_at")
      .single();

    if (insertError) {
      console.error("[createGenreAction] Supabase error:", insertError);
      if (insertError.code === "23505") {
        return {
          success: false,
          error: "A genre with this name or slug already exists in the catalog.",
        };
      }
      if (insertError.code === "42501") {
        return {
          success: false,
          error: "Permission denied: Database policy rejected genre creation.",
        };
      }
      return {
        success: false,
        error: "Failed to create genre. Please try again.",
      };
    }

    revalidatePath("/dashboard/genres");

    return {
      success: true,
      data: {
        id: inserted.id,
        name: inserted.name,
        slug: inserted.slug,
        created_at: inserted.created_at,
        book_count: 0,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[createGenreAction] Unexpected error:", message);
    return {
      success: false,
      error: "An unexpected error occurred while creating the genre.",
    };
  }
}

/**
 * Update an existing genre's name and slug.
 */
export async function updateGenreAction(params: {
  id: string;
  name: string;
  slug: string;
}): Promise<GenreActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const id = (params.id || "").trim();
  const name = (params.name || "").trim();
  const rawSlug = (params.slug || "").trim();
  const slug = generateSlug(rawSlug || name);

  if (!id) {
    return { success: false, error: "Missing genre identifier." };
  }

  const fieldErrors: { name?: string; slug?: string } = {};

  if (!name) {
    fieldErrors.name = "Genre name is required.";
  } else if (name.length > 100) {
    fieldErrors.name = "Genre name cannot exceed 100 characters.";
  }

  if (!slug) {
    fieldErrors.slug = "Genre slug is required.";
  } else if (!isValidSlug(slug)) {
    fieldErrors.slug =
      "Slug must contain only lowercase letters, numbers, and hyphens (e.g. 'science-fiction').";
  } else if (slug.length > 100) {
    fieldErrors.slug = "Slug cannot exceed 100 characters.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { success: false, fieldErrors };
  }

  try {
    const supabase = await createClient();

    // Check for conflicts with OTHER records
    const { data: conflicts, error: conflictErr } = await supabase
      .from("genres")
      .select("id, name, slug")
      .neq("id", id)
      .or(`name.ilike.${name},slug.eq.${slug}`)
      .limit(1);

    if (conflictErr) {
      console.warn("[updateGenreAction] Conflict pre-check warning:", conflictErr.message);
    } else if (conflicts && conflicts.length > 0) {
      const match = conflicts[0];
      if (match.slug === slug) {
        return {
          success: false,
          fieldErrors: { slug: `Another genre is already using the slug "${slug}".` },
        };
      }
      if (match.name.toLowerCase() === name.toLowerCase()) {
        return {
          success: false,
          fieldErrors: { name: `Another genre is already named "${name}".` },
        };
      }
    }

    // Update the genre
    const { data: updated, error: updateError } = await supabase
      .from("genres")
      .update({
        name,
        slug,
      })
      .eq("id", id)
      .select("id, name, slug, created_at")
      .single();

    if (updateError) {
      console.error("[updateGenreAction] Supabase error:", updateError);
      if (updateError.code === "23505") {
        return {
          success: false,
          error: "A genre with this name or slug already exists in the catalog.",
        };
      }
      if (updateError.code === "42501") {
        return {
          success: false,
          error: "Permission denied: Database policy rejected genre update.",
        };
      }
      return {
        success: false,
        error: "Failed to update genre. Please try again.",
      };
    }

    revalidatePath("/dashboard/genres");

    return {
      success: true,
      data: {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        created_at: updated.created_at,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[updateGenreAction] Unexpected error:", message);
    return {
      success: false,
      error: "An unexpected error occurred while updating the genre.",
    };
  }
}

/**
 * Delete a genre, verifying no books are assigned to it.
 * Never alters or cascade-deletes book records.
 */
export async function deleteGenreAction(id: string): Promise<GenreActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const genreId = (id || "").trim();
  if (!genreId) {
    return { success: false, error: "Missing genre identifier for deletion." };
  }

  try {
    const supabase = await createClient();

    // 1. Check if any book references this genre
    const { count, error: countErr } = await supabase
      .from("books")
      .select("id", { count: "exact", head: true })
      .eq("genre_id", genreId);

    if (countErr) {
      console.warn("[deleteGenreAction] Reference check warning:", countErr.message);
    } else if (count !== null && count > 0) {
      return {
        success: false,
        error: `Cannot delete genre: It is currently assigned to ${count} book${
          count === 1 ? "" : "s"
        } in your catalog. Please reassign those books before deleting this genre.`,
      };
    }

    // 2. Attempt deletion
    const { error: deleteError } = await supabase
      .from("genres")
      .delete()
      .eq("id", genreId);

    if (deleteError) {
      console.error("[deleteGenreAction] Supabase error:", deleteError);
      // Foreign key rejection (Postgres 23503)
      if (
        deleteError.code === "23503" ||
        deleteError.message.toLowerCase().includes("foreign key") ||
        deleteError.message.toLowerCase().includes("violates foreign key constraint")
      ) {
        return {
          success: false,
          error:
            "This genre is assigned to one or more books in the catalog and cannot currently be deleted.",
        };
      }
      if (deleteError.code === "42501") {
        return {
          success: false,
          error: "Permission denied: Database policy rejected genre deletion.",
        };
      }
      return {
        success: false,
        error: "Failed to delete genre. Please try again.",
      };
    }

    revalidatePath("/dashboard/genres");

    return {
      success: true,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[deleteGenreAction] Unexpected error:", message);
    return {
      success: false,
      error: "An unexpected error occurred while deleting the genre.",
    };
  }
}
