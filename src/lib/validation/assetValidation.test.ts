import JSZip from "jszip";
import { validateEpub } from "./epub";
import { validateCoverImage } from "./cover";

async function runTests() {
  console.log("=== Running Asset Validation Tests ===");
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

  // 1. Valid EPUB test
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0"?>
    <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
      <rootfiles>
        <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
      </rootfiles>
    </container>`
  );
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="utf-8"?>
    <package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:title>The Great Novel</dc:title>
        <dc:creator>Jane Doe</dc:creator>
        <dc:language>en</dc:language>
      </metadata>
    </package>`
  );
  const validEpubBuffer = await zip.generateAsync({ type: "nodebuffer" });

  const validRes = await validateEpub(validEpubBuffer, "my-book.epub");
  assert(validRes.valid === true, "Valid EPUB archive is accepted");
  assert(validRes.titleFromMetadata === "The Great Novel", "Extracted title matches OPF");
  assert(validRes.authorFromMetadata === "Jane Doe", "Extracted author matches OPF");
  assert(validRes.languageFromMetadata === "en", "Extracted language matches OPF");

  // 2. Reject PDF masquerading as EPUB
  const fakePdfBuffer = Buffer.from("%PDF-1.7\n%fake pdf content that is not an epub");
  const pdfRes = await validateEpub(fakePdfBuffer, "sneaky.epub");
  assert(pdfRes.valid === false, "PDF disguised as .epub is rejected");
  assert(pdfRes.error?.includes("PDF") === true, "Error message mentions PDF rejection");

  // 3. Reject non-zip random binary file
  const randomBytes = Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05]);
  const invalidHeaderRes = await validateEpub(randomBytes, "random.epub");
  assert(invalidHeaderRes.valid === false, "Non-zip binary is rejected");

  // 4. Reject ZIP missing container.xml
  const zipNoContainer = new JSZip();
  zipNoContainer.file("mimetype", "application/epub+zip");
  const noContainerBuf = await zipNoContainer.generateAsync({ type: "nodebuffer" });
  const noContainerRes = await validateEpub(noContainerBuf, "no-container.epub");
  assert(noContainerRes.valid === false, "ZIP missing container.xml is rejected");

  // 5. Reject ZIP missing OPF rootfile
  const zipNoOpf = new JSZip();
  zipNoOpf.file("mimetype", "application/epub+zip");
  zipNoOpf.file(
    "META-INF/container.xml",
    `<container><rootfiles><rootfile full-path="OEBPS/missing.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`
  );
  const noOpfBuf = await zipNoOpf.generateAsync({ type: "nodebuffer" });
  const noOpfRes = await validateEpub(noOpfBuf, "no-opf.epub");
  assert(noOpfRes.valid === false, "ZIP with missing referenced OPF is rejected");

  // 6. Cover validation tests: JPEG
  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const jpegRes = validateCoverImage(fakeJpeg, "cover.jpg");
  assert(jpegRes.valid === true && jpegRes.format === "jpeg", "Valid JPEG is accepted");

  // 7. Cover validation tests: PNG
  const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const pngRes = validateCoverImage(fakePng, "cover.png");
  assert(pngRes.valid === true && pngRes.format === "png", "Valid PNG is accepted");

  // 8. Cover validation tests: WebP
  const fakeWebp = Buffer.alloc(16);
  fakeWebp.write("RIFF", 0);
  fakeWebp.writeUInt32LE(8, 4);
  fakeWebp.write("WEBP", 8);
  const webpRes = validateCoverImage(fakeWebp, "cover.webp");
  assert(webpRes.valid === true && webpRes.format === "webp", "Valid WebP is accepted");

  // 9. Reject SVG disguised as JPG
  const fakeSvg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
  const svgRes = validateCoverImage(fakeSvg, "xss.jpg");
  assert(svgRes.valid === false, "SVG disguised as image is rejected");

  // 10. Reject PDF as cover image
  const pdfCoverRes = validateCoverImage(fakePdfBuffer, "doc.pdf");
  assert(pdfCoverRes.valid === false, "PDF as cover image is rejected");

  console.log(`\n=== Validation Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
