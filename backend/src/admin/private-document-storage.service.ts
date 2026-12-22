import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

@Injectable()
export class PrivateDocumentStorageService {
  private root(): string {
    const configured = process.env.DOCUMENT_STORAGE_DIR;
    const root = resolve(configured ?? resolve(process.cwd(), "private-documents"));
    const forbiddenRoots = [resolve(process.cwd(), "dist"), resolve(process.cwd(), "public"), resolve(process.cwd(), "../frontend/public"), resolve(process.cwd(), "../frontend/.next")];
    if (!isAbsolute(root) || forbiddenRoots.some((forbidden) => root === forbidden || root.startsWith(`${forbidden}${sep}`))) {
      throw new ServiceUnavailableException("Private document storage configuration is unsafe");
    }
    return root;
  }

  async save(buffer: Buffer, extension: "pdf" | "json"): Promise<string> {
    const root = this.root();
    await mkdir(root, { recursive: true, mode: 0o700 });
    const reference = `${randomUUID()}.${extension}`;
    const target = this.target(reference);
    await writeFile(target, buffer, { flag: "wx", mode: 0o600 });
    return reference;
  }

  async read(reference: string): Promise<Buffer> {
    try { return await readFile(this.target(reference)); }
    catch { throw new ServiceUnavailableException("Private document is unavailable"); }
  }

  async remove(reference: string): Promise<void> {
    try { await rm(this.target(reference), { force: true }); }
    catch { /* failed cleanup leaves an inaccessible private orphan, never a public URL */ }
  }

  private target(reference: string): string {
    if (!/^[0-9a-f-]{36}\.(pdf|json)$/.test(reference)) throw new ServiceUnavailableException("Private document reference is invalid");
    const root = this.root();
    const target = resolve(root, reference);
    const pathFromRoot = relative(root, target);
    if (!pathFromRoot || pathFromRoot.startsWith("..") || pathFromRoot.includes(sep)) throw new ServiceUnavailableException("Private document reference is invalid");
    return target;
  }
}
