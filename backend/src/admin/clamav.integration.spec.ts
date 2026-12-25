import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { ClamAvScannerService } from "./clamav-scanner.service";

test("real local ClamAV accepts a harmless PDF and rejects the standard antivirus test fixture", async () => {
  const previous = { host: process.env.DOCUMENT_SCANNER_HOST, port: process.env.DOCUMENT_SCANNER_PORT };
  process.env.DOCUMENT_SCANNER_HOST = "127.0.0.1";
  process.env.DOCUMENT_SCANNER_PORT = "3310";
  const scanner = new ClamAvScannerService();
  try {
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]).drawText("Disposable clean PDF", { x: 30, y: 300, size: 12 });
    await scanner.scan(Buffer.from(await pdf.save()));
    const testFixture = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
    await assert.rejects(() => scanner.scan(testFixture), (error: { getStatus?: () => number }) => error.getStatus?.() === 422);
  } finally {
    restore("DOCUMENT_SCANNER_HOST", previous.host);
    restore("DOCUMENT_SCANNER_PORT", previous.port);
  }
});

test("scanner unavailability fails closed", async () => {
  const previous = { host: process.env.DOCUMENT_SCANNER_HOST, port: process.env.DOCUMENT_SCANNER_PORT };
  process.env.DOCUMENT_SCANNER_HOST = "127.0.0.1";
  process.env.DOCUMENT_SCANNER_PORT = "1";
  try {
    await assert.rejects(() => new ClamAvScannerService().scan(Buffer.from("test")),
      (error: { getStatus?: () => number; message?: string }) => error.getStatus?.() === 503 && !!error.message?.includes("scanner is unreachable"));
  } finally {
    restore("DOCUMENT_SCANNER_HOST", previous.host);
    restore("DOCUMENT_SCANNER_PORT", previous.port);
  }
});

test("a scanner closing without a verdict fails the upload", { timeout: 5_000 }, async () => {
  const previous = { host: process.env.DOCUMENT_SCANNER_HOST, port: process.env.DOCUMENT_SCANNER_PORT };
  const server = createServer(socket => {
    socket.on("error", () => {});
    const frameSize = Buffer.byteLength("zINSTREAM\0") + 4 + Buffer.byteLength("test") + 4;
    let received = 0;
    socket.on("data", chunk => {
      received += chunk.length;
      if (received >= frameSize) socket.end();
    });
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    process.env.DOCUMENT_SCANNER_HOST = "127.0.0.1";
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    process.env.DOCUMENT_SCANNER_PORT = String(address.port);
    await assert.rejects(() => new ClamAvScannerService().scan(Buffer.from("test")),
      (error: { getStatus?: () => number; message?: string }) => error.getStatus?.() === 503 && !!error.message?.includes("closed the connection"));
  } finally {
    restore("DOCUMENT_SCANNER_HOST", previous.host);
    restore("DOCUMENT_SCANNER_PORT", previous.port);
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

function restore(key: string, value: string | undefined) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
