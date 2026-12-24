import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from "@nestjs/common";
import { Role } from "../generated/prisma/client";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { AdminMfaGuard } from "./admin-mfa.guard";
import { VerifiedEmailGuard } from "./verified-email.guard";
import { AdminOperationsService } from "./admin-operations.service";

@Controller("admin")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class AdminOperationsController {
  constructor(private readonly operations: AdminOperationsService) {}

  @Get("dashboard") dashboard() { return this.operations.dashboard(); }

  @Get("customers") customers(@Query("page") page?: string, @Query("pageSize") pageSize?: string, @Query("search") search?: string, @Query("verification") verification?: string) {
    if (verification && !["verified", "unverified"].includes(verification)) throw new BadRequestException("Invalid verification filter");
    if (search && search.length > 200) throw new BadRequestException("Search is too long");
    return this.operations.customers(integer(page, 1, 1_000_000), integer(pageSize, 25, 100), search, verification);
  }

  @Get("customers/:id") customer(@Param("id", ParseUUIDPipe) id: string) { return this.operations.customer(id); }

  @Get("audit-logs") auditLogs(@Query("page") page?: string, @Query("pageSize") pageSize?: string, @Query("search") search?: string, @Query("action") action?: string) {
    if (search && search.length > 200 || action && action.length > 120) throw new BadRequestException("Search filter is too long");
    return this.operations.auditLogs(integer(page, 1, 1_000_000), integer(pageSize, 25, 100), search, action);
  }
}

function integer(raw: string | undefined, fallback: number, max: number) {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) throw new BadRequestException("Pagination values are invalid");
  return value;
}
