import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument, PDFName } from "pdf-lib";
import { DocumentSecurityService } from "./document-security.service";

const previousLimit = process.env.DOCUMENT_MAX_PDF_BYTES;

test("document inspection rejects malformed, oversized and active-content PDFs", async () => {
  const scanner = { scan: async () => undefined };
  const service = new DocumentSecurityService(scanner as never, {} as never, {} as never);
  await assert.rejects(() => service.inspect(upload(Buffer.from("%PDF-not-a-document")), "pdf"), /malformed|unsupported/i);

  const safe = await PDFDocument.create(); safe.addPage([300, 400]);
  const safeBytes = Buffer.from(await safe.save());
  process.env.DOCUMENT_MAX_PDF_BYTES = "1024";
  await assert.rejects(() => service.inspect(upload(Buffer.concat([safeBytes, Buffer.alloc(1100)])), "pdf"), /exceeds the configured size limit/i);
  if (previousLimit === undefined) delete process.env.DOCUMENT_MAX_PDF_BYTES; else process.env.DOCUMENT_MAX_PDF_BYTES = previousLimit;

  const active = await PDFDocument.create(); active.addPage([300, 400]);
  active.catalog.set(PDFName.of("OpenAction"), active.context.obj({ S: PDFName.of("JavaScript"), JS: "app.alert(1)" }));
  const activeBytes = Buffer.from(await active.save());
  await assert.rejects(() => service.inspect(upload(activeBytes), "pdf"), /active content/i);
});

function upload(buffer: Buffer): Express.Multer.File {
  return { buffer, size: buffer.length, originalname: "fixture.pdf", mimetype: "application/pdf" } as Express.Multer.File;
}
