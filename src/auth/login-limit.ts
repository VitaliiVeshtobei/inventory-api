import { createHash } from "node:crypto";

const MAX_FAILURES = 10;
const FORGET_AFTER_MS = 15 * 60 * 1000;

interface Failures {
  count: number;
  /** When the count is forgotten, and with it the block. */
  expiresAt: number;
}

// Login accepts usernames of any length, so a hash keeps the keys small.
function keyOf(username: string): string {
  return createHash("sha256").update(username).digest("base64url");
}

/**
 * Limits password guessing: blocks login for a username after too many
 * consecutive failures. Expects usernames in lower case.
 */
export class LoginLimit {
  // Ordered by expiry, because each attempt moves its entry to the end.
  readonly #failures = new Map<string, Failures>();

  /**
   * Returns undefined if the attempt may proceed, or in how many seconds to
   * retry if login for the username is blocked.
   *
   * The attempt counts as failed until `reset`, so that parallel attempts
   * cannot all pass before the first of them fails.
   */
  startAttempt(username: string): number | undefined {
    const now = Date.now();
    this.#dropExpired(now);

    const key = keyOf(username);
    const failures = this.#failures.get(key);
    if (failures && failures.count >= MAX_FAILURES) {
      return Math.ceil((failures.expiresAt - now) / 1000);
    }
    this.#failures.delete(key);
    this.#failures.set(key, {
      count: (failures?.count ?? 0) + 1,
      expiresAt: now + FORGET_AFTER_MS,
    });
    return undefined;
  }

  /** Forgets the failures after a successful login. */
  reset(username: string): void {
    this.#failures.delete(keyOf(username));
  }

  // There is no scheduler, so each attempt cleans up.
  #dropExpired(now: number): void {
    for (const [key, { expiresAt }] of this.#failures) {
      if (expiresAt > now) {
        break;
      }
      this.#failures.delete(key);
    }
  }
}
