import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";

export const CUSTOMER_PASSWORD_MIN = 8;
export const STAFF_PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

@Injectable()
export class PasswordPolicy {
  async check(password: string, minimum = CUSTOMER_PASSWORD_MIN) {
    const length = Array.from(password).length;
    if (length < minimum || length > PASSWORD_MAX) {
      throw new BadRequestException(`Use ${minimum} to ${PASSWORD_MAX} characters for your password.`);
    }

    // Pwned Passwords uses SHA-1 for its lookup protocol only. Store Argon2id hashes.
    const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
    let matches: string;
    try {
      const response = await fetch(`https://api.pwnedpasswords.com/range/${digest.slice(0, 5)}`, {
        headers: { "Add-Padding": "true" },
        signal: AbortSignal.timeout(5_000),
        redirect: "error",
      });
      if (!response.ok) throw new Error();
      matches = await response.text();
      if (!/^[A-F0-9]{35}:\d+\r?$/m.test(matches)) throw new Error();
    } catch {
      throw new ServiceUnavailableException("We couldn’t check this password right now. Please try again shortly.");
    }
    const suffix = digest.slice(5);
    if (matches.split(/\r?\n/).some(line => line.startsWith(`${suffix}:`) && Number(line.slice(36)) > 0)) {
      throw new BadRequestException("Choose a different password. This password is common or has appeared in a data breach.");
    }
  }
}
