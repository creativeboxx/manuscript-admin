export type PublicationStatus = "draft" | "published" | "unpublished";

export interface Book {
  id: string;
  title: string;
  author_name: string;
  short_description: string | null;
  cover_path: string | null;
  epub_path: string | null;
  language: string | null;
  genre_id: string | null;
  publication_status: PublicationStatus;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  author_id?: string | null;
  submission_id?: string | null;
}

export interface BookWithGenre extends Book {
  genre?: {
    id: string;
    name: string;
    slug: string;
  } | null;
}

export interface BookStatusCounts {
  total: number;
  published: number;
  draft: number;
  unpublished: number;
}

export type BookSortOption =
  | "recently_updated"
  | "recently_created"
  | "title_asc"
  | "title_desc";

export interface BookFilterParams {
  search?: string;
  genreId?: string;
  status?: PublicationStatus | "all";
  sortBy?: BookSortOption;
  page?: number;
  pageSize?: number;
}

export interface BooksListResponse {
  success: boolean;
  data?: BookWithGenre[];
  totalCount?: number;
  counts?: BookStatusCounts;
  page?: number;
  pageSize?: number;
  error?: string;
}

export interface BookFieldErrors {
  title?: string;
  author_name?: string;
  short_description?: string;
  genre_id?: string;
  language?: string;
  epub?: string;
  cover?: string;
  submission?: string;
}

export interface CreateBookInput {
  id?: string;
  title: string;
  author_name: string;
  short_description?: string | null;
  genre_id?: string | null;
  language?: string;
  epub_path?: string;
  cover_path?: string | null;
  submission_id?: string | null;
}

export interface BookActionResponse {
  success: boolean;
  data?: BookWithGenre;
  error?: string;
  fieldErrors?: BookFieldErrors;
  signedCoverUrl?: string | null;
}

export interface BookDetailResponse {
  success: boolean;
  data?: BookWithGenre;
  signedCoverUrl?: string | null;
  signedEpubUrl?: string | null;
  error?: string;
}

export interface DeleteBookResponse {
  success: boolean;
  deletedBookId?: string;
  error?: string;
  partialCleanup?: boolean;
  recoveryRecommendation?: string;
}

