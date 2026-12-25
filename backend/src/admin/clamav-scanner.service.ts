import { Injectable, ServiceUnavailableException, UnprocessableEntityException } from "@nestjs/common";
import { Socket, createConnection } from "node:net";

@Injectable()
export class ClamAvScannerService {
  async scan(buffer: Buffer): Promise<void> {
    const host = process.env.DOCUMENT_SCANNER_HOST?.trim();
    const port = Number(process.env.DOCUMENT_SCANNER_PORT ?? 3310);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ServiceUnavailableException("Document malware scanning is not configured. Ask the server operator to configure ClamAV and restart the backend.");
    }
    const timeout = scannerTimeoutMs();
    await new Promise<void>((resolve, reject) => {
      const socket: Socket = createConnection({ host, port });
      const chunks: Buffer[] = [];
      let received = 0;
      let finished = false;
      const finish = (error?: Error) => {
        if (finished) return;
        finished = true;
        socket.destroy();
        if (error) reject(error); else resolve();
      };
      socket.setTimeout(timeout);
      socket.once("error", () => finish(new ServiceUnavailableException("The document malware scanner is unreachable. Ask the server operator to check that ClamAV is running and healthy, then retry.")));
      socket.once("timeout", () => finish(new ServiceUnavailableException("The document malware scan timed out. Retry when ClamAV is ready.")));
      socket.once("close", () => finish(new ServiceUnavailableException("The document malware scanner closed the connection before completing the scan. Retry when ClamAV is ready.")));
      socket.on("data", (chunk) => {
        received += chunk.length;
        if (received > 4096) return finish(new ServiceUnavailableException("The document malware scanner returned an invalid response. Ask the server operator to check ClamAV."));
        chunks.push(chunk);
        if (!Buffer.concat(chunks).includes(0)) return;
        const response = Buffer.concat(chunks).toString("utf8").replace(/\0.*$/s, "").trim();
        if (/:\s*OK$/i.test(response)) finish();
        else if (/FOUND$/i.test(response)) finish(new UnprocessableEntityException("Malware was detected in an uploaded file. The upload was rejected."));
        else finish(new ServiceUnavailableException("The document malware scanner did not return a verdict. Ask the server operator to check ClamAV."));
      });
      socket.once("connect", () => {
        socket.write(Buffer.from("zINSTREAM\0", "ascii"));
        const chunkSize = 64 * 1024;
        for (let offset = 0; offset < buffer.length; offset += chunkSize) {
          const chunk = buffer.subarray(offset, Math.min(buffer.length, offset + chunkSize));
          const length = Buffer.allocUnsafe(4);
          length.writeUInt32BE(chunk.length);
          socket.write(length);
          socket.write(chunk);
        }
        socket.write(Buffer.alloc(4));
      });
    });
  }
}

function scannerTimeoutMs(): number {
  const value = Number(process.env.DOCUMENT_SCANNER_TIMEOUT_MS ?? 30_000);
  if (!Number.isInteger(value) || value < 1000 || value > 120_000) {
    throw new ServiceUnavailableException("The document scanner timeout is invalid. Ask the server operator to correct the configuration and restart the backend.");
  }
  return value;
}
