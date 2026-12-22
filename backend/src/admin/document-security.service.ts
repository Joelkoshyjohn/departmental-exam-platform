import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { extname } from "node:path";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFStream } from "pdf-lib";
import { ReproductionPermissionStatus } from "../generated/prisma/client";
import { AuthenticatedUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { ClamAvScannerService } from "./clamav-scanner.service";
import { PrivateDocumentStorageService } from "./private-document-storage.service";
import type { SourceProvenanceDto } from "./question-bank-import.dto";
import type { SourceEvidenceDto } from "./question-bank-workflow.dto";

const activePdfKeys = new Set(["/OpenAction", "/AA", "/JS", "/JavaScript", "/EmbeddedFiles", "/EF", "/RichMedia", "/XFA", "/AcroForm", "/Launch", "/SubmitForm", "/ImportData", "/GoToR", "/Rendition", "/Movie", "/Sound", "/3D", "/FileAttachment"]);
const activePdfActions = new Set(["/JavaScript", "/Launch", "/SubmitForm", "/ImportData", "/GoToR", "/Rendition", "/Movie", "/Sound", "/URI"]);

export interface CheckedUpload {
  buffer: Buffer;
  extension: "pdf" | "json";
  pageCount: number | null;
  sha256: string;
  originalFileName: string;
  mimeType: string;
}

@Injectable()
export class DocumentSecurityService {
  constructor(private readonly scanner: ClamAvScannerService, private readonly storage: PrivateDocumentStorageService, private readonly prisma: PrismaService) {}

  async inspect(file: Express.Multer.File, expected: "pdf" | "json"): Promise<CheckedUpload> {
    if (!file || !Buffer.isBuffer(file.buffer)) throw new BadRequestException("Required upload is missing");
    if (/[\\/\0]/.test(file.originalname) || extname(file.originalname).toLowerCase() !== `.${expected}`) throw new BadRequestException("Upload filename has an unsupported extension");
    const expectedMime = expected === "pdf" ? "application/pdf" : "application/json";
    if (file.mimetype.toLowerCase() !== expectedMime) throw new BadRequestException("Upload MIME type is not supported");
    const limit = expected === "pdf" ? byteLimit("DOCUMENT_MAX_PDF_BYTES", 25 * 1024 * 1024) : byteLimit("DOCUMENT_MAX_JSON_BYTES", 5 * 1024 * 1024);
    if (file.size > limit) throw new UnprocessableEntityException(`${expected.toUpperCase()} file exceeds the configured size limit`);
    await this.scanner.scan(file.buffer);
    let pageCount: number | null = null;
    if (expected === "pdf") pageCount = await validatePdf(file.buffer);
    else {
      try { new TextDecoder("utf-8", { fatal: true }).decode(file.buffer); }
      catch { throw new UnprocessableEntityException("JSON upload must be valid UTF-8"); }
    }
    return { buffer: file.buffer, extension: expected, pageCount, sha256: createHash("sha256").update(file.buffer).digest("hex"), originalFileName: file.originalname, mimeType: expectedMime };
  }

  async inspectStored(document: { storageReference: string; originalFileName: string; mimeType: string; sha256: string }, expected: "pdf" | "json"): Promise<CheckedUpload> {
    const buffer = await this.storage.read(document.storageReference);
    if (createHash("sha256").update(buffer).digest("hex") !== document.sha256) throw new UnprocessableEntityException("Stored document checksum does not match its metadata");
    return this.inspect({ buffer, size: buffer.length, originalname: document.originalFileName, mimetype: document.mimeType } as Express.Multer.File, expected);
  }

  async persistUpload(file: CheckedUpload, provenance: SourceProvenanceDto, actor: AuthenticatedUser) {
    const duplicate = await this.prisma.sourceDocument.findFirst({ where: { sha256: file.sha256 }, select: { id: true } });
    if (duplicate) throw new ConflictException({ message: "A document with this checksum already exists", sourceDocumentId: duplicate.id });
    validateProvenance(provenance);
    if (provenance.reproductionPermissionStatus === ReproductionPermissionStatus.NOT_GRANTED) throw new BadRequestException("A source marked as not granted cannot be imported");
    const storageReference = await this.storage.save(file.buffer, file.extension);
    try {
      const document = await this.prisma.$transaction(async (tx) => {
        const created = await tx.sourceDocument.create({ data: {
        originalFileName: file.originalFileName,
        mimeType: file.mimeType,
        sha256: file.sha256,
        storageReference,
        pageCount: file.pageCount,
        provenance: provenance.provenance,
        sourceOwner: provenance.sourceOwner,
        reproductionPermissionStatus: provenance.reproductionPermissionStatus,
        permissionEvidenceRef: provenance.permissionEvidenceRef,
        uploadedById: actor.id,
        }, select: { id: true, originalFileName: true, mimeType: true, sha256: true, pageCount: true, provenance: true, sourceOwner: true, reproductionPermissionStatus: true, permissionEvidenceRef: true, createdAt: true } });
        await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "source_document", targetRecordId: created.id, action: "question_bank.source_document.uploaded" }, select: { id: true } });
        return created;
      });
      return document;
    } catch (error) {
      await this.storage.remove(storageReference);
      throw error;
    }
  }

  async persistBatchDocument(file: CheckedUpload, provenance: SourceProvenanceDto, actorId: string, batchId: string, sourceReference: string, officialUrl: string | null) {
    const duplicate = await this.prisma.sourceDocument.findFirst({ where: { sha256: file.sha256, importBatchId: { not: batchId } }, select: { id: true } });
    if (duplicate) throw new ConflictException({ message: "A document with this checksum already exists", sourceDocumentId: duplicate.id });
    const storageReference = await this.storage.save(file.buffer, file.extension);
    return { storageReference, create: { originalFileName: file.originalFileName, mimeType: file.mimeType, sha256: file.sha256, storageReference, pageCount: file.pageCount, metadata: officialUrl ? { officialUrl } : undefined, provenance: provenance.provenance, sourceOwner: provenance.sourceOwner, reproductionPermissionStatus: provenance.reproductionPermissionStatus, permissionEvidenceRef: provenance.permissionEvidenceRef, sourceReference, uploadedById: actorId, importBatchId: batchId } };
  }

  async retrieve(id: string, actor: AuthenticatedUser): Promise<{ buffer: Buffer; document: { id: string; originalFileName: string; mimeType: string; sha256: string } }> {
    const document = await this.prisma.sourceDocument.findUnique({ where: { id }, select: { id: true, originalFileName: true, mimeType: true, sha256: true, storageReference: true } });
    if (!document) throw new NotFoundException("Source document not found");
    const buffer = await this.storage.read(document.storageReference);
    if (createHash("sha256").update(buffer).digest("hex") !== document.sha256) throw new UnprocessableEntityException("Stored document checksum does not match its metadata");
    await this.audit(actor.id, "source_document", "retrieved", document.id);
    return { buffer, document };
  }

  async updateSourceEvidence(id: string, dto: SourceEvidenceDto, actor: AuthenticatedUser) {
    if (dto.reproductionPermissionStatus === ReproductionPermissionStatus.CONFIRMED && !dto.permissionEvidenceRef?.trim()) throw new BadRequestException("Confirmed reproduction permission requires an evidence reference");
    const document = await this.prisma.sourceDocument.findUnique({ where: { id }, select: { id: true } });
    if (!document) throw new NotFoundException("Source document not found");
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.sourceDocument.update({ where: { id }, data: { provenance: dto.provenance.trim(), sourceOwner: dto.sourceOwner.trim(), reproductionPermissionStatus: dto.reproductionPermissionStatus, permissionEvidenceRef: dto.permissionEvidenceRef?.trim() || null }, select: { id: true, provenance: true, sourceOwner: true, reproductionPermissionStatus: true, permissionEvidenceRef: true, createdAt: true } });
      await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "source_document", targetRecordId: id, action: "question_bank.source_document.evidence_updated" } });
      return updated;
    });
    return result;
  }

  async readPrivate(reference: string): Promise<Buffer> { return this.storage.read(reference); }
  async removePrivate(reference: string): Promise<void> { return this.storage.remove(reference); }

  async purgeBatch(batchId: string): Promise<void> {
    const documents = await this.prisma.sourceDocument.findMany({ where: { importBatchId: batchId }, select: { id: true, storageReference: true } });
    await this.prisma.sourceDocument.deleteMany({ where: { importBatchId: batchId } });
    await Promise.all(documents.map((document) => this.storage.remove(document.storageReference)));
  }

  private async audit(actorUserId: string, type: string, action: string, id: string) {
    await this.prisma.adminAuditLog.create({ data: { actorUserId, targetType: type, targetRecordId: id, action: `question_bank.${type}.${action}` }, select: { id: true } });
  }
}

async function validatePdf(buffer: Buffer): Promise<number> {
  if (buffer.length < 8 || buffer.subarray(0, 8).indexOf(Buffer.from("%PDF-", "ascii")) < 0) throw new UnprocessableEntityException("PDF signature is missing");
  let pdf: PDFDocument;
  try { pdf = await PDFDocument.load(buffer, { ignoreEncryption: false, throwOnInvalidObject: true, updateMetadata: false }); }
  catch { throw new UnprocessableEntityException("PDF is malformed, encrypted, or unsupported"); }
  if (pdf.isEncrypted) throw new UnprocessableEntityException("Encrypted PDFs are not supported");
  const pageCount = pdf.getPageCount();
  if (pageCount < 1 || pageCount > pageLimit()) throw new UnprocessableEntityException("PDF page count is outside the supported range");
  inspectPdfActions(pdf);
  return pageCount;
}

function inspectPdfActions(pdf: PDFDocument): void {
  const seenRefs = new Set<string>();
  const stack: Array<{ value: unknown; depth: number }> = [{ value: pdf.catalog, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const { value, depth } = stack.pop()!;
    if (depth > 80 || ++visited > 100_000) throw new UnprocessableEntityException("PDF object graph is too complex to inspect safely");
    if (value instanceof PDFRef) {
      const reference = value.toString();
      if (seenRefs.has(reference)) continue;
      seenRefs.add(reference);
      stack.push({ value: pdf.context.lookup(value), depth: depth + 1 });
      continue;
    }
    if (value instanceof PDFDict) {
      for (const key of value.keys()) {
        const name = key.toString();
        if (activePdfKeys.has(name)) throw new UnprocessableEntityException("PDF contains unsupported active content");
        const child = value.get(key);
        if (name === "/S" && child instanceof PDFName && activePdfActions.has(child.toString())) throw new UnprocessableEntityException("PDF contains unsupported active content");
        if (child) stack.push({ value: child, depth: depth + 1 });
      }
    } else if (value instanceof PDFArray) {
      for (let index = 0; index < value.size(); index += 1) stack.push({ value: value.get(index), depth: depth + 1 });
    } else if (value instanceof PDFStream) stack.push({ value: value.dict, depth: depth + 1 });
  }
}

function byteLimit(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1024 || value > 100 * 1024 * 1024) throw new BadRequestException(`${name} must be between 1024 and 104857600`);
  return value;
}
function validateProvenance(value: SourceProvenanceDto): void {
  if (!value || typeof value.provenance !== "string" || !value.provenance.trim() || value.provenance.length > 2000 || typeof value.sourceOwner !== "string" || !value.sourceOwner.trim() || value.sourceOwner.length > 500 || !Object.values(ReproductionPermissionStatus).includes(value.reproductionPermissionStatus) || value.permissionEvidenceRef != null && (typeof value.permissionEvidenceRef !== "string" || value.permissionEvidenceRef.length > 500)) throw new BadRequestException("Source provenance is invalid");
}
function pageLimit(): number {
  const value = Number(process.env.DOCUMENT_MAX_PDF_PAGES ?? 2000);
  if (!Number.isInteger(value) || value < 1 || value > 10_000) throw new BadRequestException("DOCUMENT_MAX_PDF_PAGES is invalid");
  return value;
}
