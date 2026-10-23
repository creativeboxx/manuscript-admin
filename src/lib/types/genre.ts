export interface Genre {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  book_count?: number;
}

export interface GenreFormValues {
  name: string;
  slug: string;
}

export interface GenreFieldErrors {
  name?: string;
  slug?: string;
}

export interface GenreActionResponse {
  success: boolean;
  data?: Genre;
  error?: string;
  fieldErrors?: GenreFieldErrors;
}

export interface GenresListResponse {
  success: boolean;
  data?: Genre[];
  error?: string;
}
