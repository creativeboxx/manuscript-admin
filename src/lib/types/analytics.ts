export type AnalyticsTimeframe = "7d" | "30d" | "90d" | "all";

export interface ProgressDistribution {
  "0-25%": number;
  "26-50%": number;
  "51-75%": number;
  "76-100%": number;
}

export interface RatingBreakdown {
  averageRating: number;
  totalReviews: number;
  fiveStarCount: number;
  fourStarCount: number;
  threeStarCount: number;
  twoStarCount: number;
  oneStarCount: number;
}

export interface TrendPoint {
  label: string;
  timestampEpochMs: number;
  readersCount: number;
  downloadsCount: number;
  startsCount: number;
}

export interface AuthorBookAnalytics {
  bookId: string;
  timeframe: AnalyticsTimeframe;
  totalDownloads: number;
  uniqueReaders: number;
  readingStarts: number;
  completionRatePercent: number;
  progressDistribution: ProgressDistribution;
  ratingBreakdown: RatingBreakdown;
  trendPoints: TrendPoint[];
  hasRecordedActivity: boolean;
}

export interface AnalyticsBookOption {
  id: string;
  title: string;
  author_name: string;
  cover_path: string | null;
  publication_status: string;
  author_id?: string | null;
}

export interface AnalyticsDataResponse {
  success: boolean;
  data?: AuthorBookAnalytics;
  error?: string;
  errorCode?: string;
}

export interface AnalyticsBooksListResponse {
  success: boolean;
  books: AnalyticsBookOption[];
  isAdmin: boolean;
  error?: string;
}

