import { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin";
import { getSubmissionsAction } from "./actions";
import { SubmissionsManager } from "@/components/submissions/SubmissionsManager";
import type { SubmissionStatusCounts } from "@/lib/types/submission";

export const metadata: Metadata = {
  title: "Submissions Queue · Manuscript Admin",
  description: "Review and moderate author manuscript submissions.",
};

export const dynamic = "force-dynamic";

export default async function SubmissionsPage() {
  // Ensure the user is an authorized administrator
  await requireAdmin();

  // Load initial page of submissions from server action
  const initialResult = await getSubmissionsAction({
    page: 1,
    pageSize: 10,
    status: "all",
    sortBy: "newest",
  });

  const defaultCounts: SubmissionStatusCounts = {
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  };

  return (
    <SubmissionsManager
      initialSubmissions={
        initialResult.success && initialResult.data ? initialResult.data : []
      }
      initialCounts={initialResult.counts ?? defaultCounts}
      initialTotalCount={initialResult.totalCount ?? 0}
      initialError={!initialResult.success ? initialResult.error : null}
    />
  );
}
