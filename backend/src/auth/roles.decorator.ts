import { SetMetadata } from "@nestjs/common";
import { Role } from "../generated/prisma/client";

export const ROLES_METADATA = "auth:roles";
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_METADATA, roles);
