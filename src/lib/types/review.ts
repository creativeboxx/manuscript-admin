export interface Review {
  id: string;
  book_id: string;
  user_id: string;
  rating: number; // 1 to 5
  review_text: string | null;
  created_at: string;
  updated_at: string;
  book?: {
    id: string;
    title: string;
    author_name: string;
    cover_path: string | null;
    publication_status: string;
  } | null;
}

export interface BookRatingBreakdown {
  book_id: string;
  average_rating: number;
  total_reviews: number;
  five_star_count: number;
  four_star_count: number;
  three_star_count: number;
  two_star_count: number;
  one_star_count: number;
}

export interface ReviewsSummaryStats {
  total_reviews: number;
  average_rating: number;
  five_star_count: number;
  four_star_count: number;
  three_star_count: number;
  two_star_count: number;
  one_star_count: number;
}

export type ReviewRatingFilter = "all" | 1 | 2 | 3 | 4 | 5;

export interface ReviewFilterParams {
  rating?: ReviewRatingFilter;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ReviewsListResponse {
  success: boolean;
  data?: Review[];
  stats?: ReviewsSummaryStats;
  totalCount?: number;
  error?: string;
}

