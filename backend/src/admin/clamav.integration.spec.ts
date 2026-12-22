import assert from "node:assert/strict";
import { test } from "node:test";
import { ClamAvScannerService } from "./clamav-scanner.service";

test("real local ClamAV accepts a harmless PDF and rejects the standard antivirus test fixture", async () => {
  const previous = { host: process.env.DOCUMENT_SCANNER_HOST, port: process.env.DOCUMENT_SCANNER_PORT };
  process.env.DOCUMENT_SCANNER_HOST = "127.0.0.1";
  process.env.DOCUMENT_SCANNER_PORT = "3310";
  const scanner = new ClamAvScannerService();
  try {
    await scanner.scan(Buffer.from("%PDF-1.4\n%% harmless development fixture\n%%EOF\n"));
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
    await assert.rejects(() => new ClamAvScannerService().scan(Buffer.from("test")), (error: { getStatus?: () => number }) => error.getStatus?.() === 503);
  } finally {
    restore("DOCUMENT_SCANNER_HOST", previous.host);
    restore("DOCUMENT_SCANNER_PORT", previous.port);
  }
});

function restore(key: string, value: string | undefined) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
