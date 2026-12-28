import type { StaffRole } from "../generated/prisma/client";

/**
 * Authenticated caller, resolved from the Staff row on every request.
 * companyId always comes from this context, never from the request body,
 * params, or query string.
 */
export interface AuthContext {
  readonly staffId: string;
  readonly companyId: string;
  readonly outletId: string | null;
  readonly role: StaffRole;
  readonly email: string;
}
