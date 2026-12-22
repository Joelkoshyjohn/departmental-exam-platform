import { Injectable, ServiceUnavailableException, UnprocessableEntityException } from "@nestjs/common";
import { Socket, createConnection } from "node:net";

@Injectable()
export class ClamAvScannerService {
  async scan(buffer: Buffer): Promise<void> {
    const host = process.env.DOCUMENT_SCANNER_HOST;
    const port = Number(process.env.DOCUMENT_SCANNER_PORT ?? 3310);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ServiceUnavailableException("Document malware scanning is not configured");
    }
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
      socket.setTimeout(scannerTimeoutMs());
      socket.once("error", () => finish(new ServiceUnavailableException("Document malware scanner is unavailable")));
      socket.once("timeout", () => finish(new ServiceUnavailableException("Document malware scan timed out")));
      socket.on("data", (chunk) => {
        received += chunk.length;
        if (received > 4096) return finish(new ServiceUnavailableException("Invalid malware scanner response"));
        chunks.push(chunk);
        if (!Buffer.concat(chunks).includes(0)) return;
        const response = Buffer.concat(chunks).toString("utf8").replace(/\0.*$/s, "").trim();
        if (/:\s*OK$/i.test(response)) finish();
        else if (/FOUND$/i.test(response)) finish(new UnprocessableEntityException("Uploaded document failed malware scanning"));
        else finish(new ServiceUnavailableException("Document malware scan did not complete"));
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
  if (!Number.isInteger(value) || value < 1000 || value > 120_000) throw new ServiceUnavailableException("Document scanner timeout configuration is invalid");
  return value;
}
