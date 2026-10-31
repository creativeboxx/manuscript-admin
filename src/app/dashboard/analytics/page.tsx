import { Metadata } from "next";
import {
  getEligibleBooksForAnalyticsAction,
  getAuthorBookAnalyticsAction,
} from "./actions";
import { AnalyticsDashboard } from "@/components/analytics/AnalyticsDashboard";
import {
  resolveSelectedBookId,
  resolveAnalyticsTimeframe,
} from "@/lib/validation/analyticsValidation";

export const metadata: Metadata = {
  title: "Reader Analytics · Manuscript Admin",
  description: "Track reader downloads, audience engagement, reading completions, and verified reader ratings.",
};

export const dynamic = "force-dynamic";

interface AnalyticsPageProps {
  searchParams?: Promise<{
    bookId?: string;
    timeframe?: string;
  }>;
}

export default async function AnalyticsPage(props: AnalyticsPageProps) {
  const searchParams = props.searchParams ? await props.searchParams : {};

  // 1. Fetch eligible books for the authenticated user (admin gets all published, author gets own published)
  const booksResult = await getEligibleBooksForAnalyticsAction();
  const eligibleBooks = booksResult.books || [];
  const isAdmin = booksResult.isAdmin;

  // 2. Resolve selected book ID securely against eligible books
  const selectedBookId = resolveSelectedBookId(
    searchParams.bookId,
    eligibleBooks
  );

  // 3. Resolve timeframe with safe fallback to '30d'
  const timeframe = resolveAnalyticsTimeframe(searchParams.timeframe);

  // 4. Fetch initial analytics if a book is selected
  let initialAnalytics = null;
  let initialError: string | undefined = booksResult.error;

  if (selectedBookId) {
    const analyticsResult = await getAuthorBookAnalyticsAction(
      selectedBookId,
      timeframe
    );
    if (analyticsResult.success && analyticsResult.data) {
      initialAnalytics = analyticsResult.data;
    } else {
      initialError = analyticsResult.error || "Failed to load reader analytics.";
    }
  }

  return (
    <AnalyticsDashboard
      key={`${selectedBookId}:${timeframe}`}
      initialBooks={eligibleBooks}
      initialSelectedBookId={selectedBookId}
      initialTimeframe={timeframe}
      initialAnalytics={initialAnalytics}
      initialError={initialError}
      isAdmin={isAdmin}
    />
  );
}

