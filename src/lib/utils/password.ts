// Unambiguous lowercase letters and digits (excludes 0, o, 1, l, i)
const READABLE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/**
 * Generates a readable 12-character password formatted as "xxxx-xxxx-xxxx"
 * using rejection sampling (zero modulo bias), safe for handing to students on paper.
 */
export function generateReadablePassword(): string {
  const length = 12;
  const alphabetLen = READABLE_ALPHABET.length;
  const maxValid = Math.floor(256 / alphabetLen) * alphabetLen;
  const chars: string[] = [];
  const buf = new Uint8Array(24);

  while (chars.length < length) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && chars.length < length; i += 1) {
      const byteVal = buf[i] ?? 255;
      if (byteVal < maxValid) {
        chars.push(READABLE_ALPHABET[byteVal % alphabetLen] ?? "a");
      }
    }
  }

  const joined = chars.join("");
  return `${joined.slice(0, 4)}-${joined.slice(4, 8)}-${joined.slice(8, 12)}`;
}
