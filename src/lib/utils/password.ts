// Unambiguous lowercase letters and digits (excludes 0, o, 1, l, i)
const READABLE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/**
 * Generates a readable 9-character password formatted as "xxxx-xxxx"
 * (for example "k7m4-p9x2"), safe for handing to students on paper.
 */
export function generateReadablePassword(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);

  let chars = "";
  for (let i = 0; i < bytes.length; i += 1) {
    chars += READABLE_ALPHABET[bytes[i] % READABLE_ALPHABET.length];
  }

  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}
