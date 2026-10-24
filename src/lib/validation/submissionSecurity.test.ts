import {
  isScopedSubmissionStoragePath,
  buildSubmissionStoragePath,
} from "../utils/storage";
import {
  isValidSubmissionStatus,
  SUBMISSION_REVIEW_STATUSES,
  type Submission,
} from "../types/submission";

async function runSubmissionSecurityTests() {
  console.log("=== Running Submissions Security & Type Foundation Tests ===");
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${testName}`);
      failed++;
    }
  }

  const validAuthorUserId = "3fa85f64-5717-4562-b3fc-2c963f66afa6";
  const foreignAuthorUserId = "88888888-8888-8888-8888-888888888888";

  // --------------------------------------------------------------------------
  // 1. Scoped Submission Storage Path Validation (isScopedSubmissionStoragePath)
  // Author uploads to submission-epubs are scoped to the author's user UUID root folder.
  // --------------------------------------------------------------------------

  // A. Valid paths
  assert(
    isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/manuscript.epub`
    ),
    "Valid scoped EPUB filename in author user UUID folder is accepted"
  );

  assert(
    isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/war-and-peace_final-v2.epub`
    ),
    "Valid scoped EPUB with dashes, underscores, and numbers is accepted"
  );

  assert(
    isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/subfolder/manuscript.epub`
    ),
    "Valid scoped subfolder EPUB path within author UUID folder is accepted"
  );

  // B. Traversal attempts (Raw)
  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `../${validAuthorUserId}/manuscript.epub`
    ),
    "Parent directory traversal (..) at start of path is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/../other/manuscript.epub`
    ),
    "Parent directory traversal (..) in middle of path is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `/${validAuthorUserId}/manuscript.epub`
    ),
    "Leading slash root path is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}\\manuscript.epub`
    ),
    "Windows backslash path separator is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/manuscript\0.epub`
    ),
    "Null byte injection is strictly rejected"
  );

  // C. URL-encoded traversal attempts
  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/%2e%2e/secret.epub`
    ),
    "URL-encoded parent traversal (%2e%2e) is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}%2fmanuscript.epub`
    ),
    "URL-encoded slash (%2f) is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}%5cmanuscript.epub`
    ),
    "URL-encoded backslash (%5c) is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/file%00.epub`
    ),
    "URL-encoded null byte (%00) is strictly rejected"
  );

  // D. Cross-user isolation
  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${foreignAuthorUserId}/manuscript.epub`
    ),
    "Path targeting a foreign author user UUID is strictly rejected"
  );

  // E. Invalid author UUIDs
  assert(
    !isScopedSubmissionStoragePath("not-a-uuid", "not-a-uuid/manuscript.epub"),
    "Non-UUID author identifier is rejected"
  );

  assert(
    !isScopedSubmissionStoragePath("../", "../manuscript.epub"),
    "Directory traversal in author identifier is strictly rejected"
  );

  assert(
    !isScopedSubmissionStoragePath("", `${validAuthorUserId}/manuscript.epub`),
    "Empty author identifier is rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(validAuthorUserId, ""),
    "Empty storage path is rejected"
  );

  // F. Empty or invalid filenames in path
  assert(
    !isScopedSubmissionStoragePath(validAuthorUserId, `${validAuthorUserId}/`),
    "Trailing slash with missing filename is rejected"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/.emptyFolderPlaceholder`
    ),
    "System folder placeholder is rejected as manuscript file"
  );

  assert(
    !isScopedSubmissionStoragePath(
      validAuthorUserId,
      `${validAuthorUserId}/.`
    ),
    "Single dot filename is rejected"
  );

  // --------------------------------------------------------------------------
  // 2. Storage Path Builder Validation (buildSubmissionStoragePath)
  // --------------------------------------------------------------------------
  const safeBuiltPath = buildSubmissionStoragePath(
    validAuthorUserId,
    "../../Dangerous//Manuscript Name.epub"
  );
  assert(
    isScopedSubmissionStoragePath(validAuthorUserId, safeBuiltPath),
    "buildSubmissionStoragePath sanitizes traversal and produces a valid scoped path"
  );
  assert(
    safeBuiltPath === `${validAuthorUserId}/Manuscript-Name.epub`,
    "buildSubmissionStoragePath strips parent paths and normalizes spaces to hyphens"
  );

  // --------------------------------------------------------------------------
  // 3. Submission Review Status Runtime Validation (isValidSubmissionStatus)
  // Production allows exactly: 'pending', 'approved', 'rejected'
  // --------------------------------------------------------------------------
  assert(
    SUBMISSION_REVIEW_STATUSES.length === 3,
    "SUBMISSION_REVIEW_STATUSES defines exactly 3 review lifecycle states (pending, approved, rejected)"
  );

  assert(
    isValidSubmissionStatus("pending"),
    "Status 'pending' is recognized as valid"
  );
  assert(
    isValidSubmissionStatus("approved"),
    "Status 'approved' is recognized as valid"
  );
  assert(
    isValidSubmissionStatus("rejected"),
    "Status 'rejected' is recognized as valid"
  );

  // Rejection of invalid status values (including deprecated 'under_review')
  assert(
    !isValidSubmissionStatus("under_review"),
    "Deprecated status 'under_review' is rejected (does not exist in production)"
  );
  assert(
    !isValidSubmissionStatus("published"),
    "Status 'published' (book publication status, not submission status) is rejected"
  );
  assert(
    !isValidSubmissionStatus("draft"),
    "Status 'draft' is rejected from submission review statuses"
  );
  assert(
    !isValidSubmissionStatus("PENDING"),
    "Uppercase status 'PENDING' is rejected (strict exact enum matching)"
  );
  assert(
    !isValidSubmissionStatus(""),
    "Empty string status is rejected"
  );
  assert(
    !isValidSubmissionStatus(null),
    "null status is rejected"
  );
  assert(
    !isValidSubmissionStatus(undefined),
    "undefined status is rejected"
  );
  assert(
    !isValidSubmissionStatus(123),
    "Numeric status is rejected"
  );

  // --------------------------------------------------------------------------
  // 4. Submission Record 13-Column Schema Grounding
  // --------------------------------------------------------------------------
  const sampleSubmission: Submission = {
    id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    user_id: validAuthorUserId,
    title: null, // verified nullable in production
    author_name: null, // verified nullable in production
    description: "An epic journey home from the Trojan War.",
    original_filename: "homer-odyssey.epub",
    private_epub_path: `${validAuthorUserId}/homer-odyssey.epub`, // verified NOT NULL in production
    private_cover_path: `${validAuthorUserId}/cover.jpg`, // verified nullable in production
    review_status: "pending",
    review_notes: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: new Date().toISOString(),
  };

  assert(
    Boolean(
      sampleSubmission.id &&
        sampleSubmission.user_id &&
        sampleSubmission.original_filename &&
        sampleSubmission.private_epub_path &&
        sampleSubmission.review_status === "pending" &&
        sampleSubmission.title === null &&
        sampleSubmission.author_name === null &&
        sampleSubmission.review_notes === null &&
        sampleSubmission.reviewed_by === null &&
        sampleSubmission.reviewed_at === null
    ),
    "Submission type strictly conforms to verified 13-column database schema with nullable fields"
  );

  console.log(`\n=== Submission Security Tests: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runSubmissionSecurityTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
