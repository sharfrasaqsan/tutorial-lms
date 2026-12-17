import type { McqOption } from "./status";

const DISPLAY_LETTERS: readonly McqOption[] = ["A", "B", "C", "D"];

export interface ShuffledDisplayOption {
  /** Letter shown in the UI from top to bottom ('A', 'B', 'C', 'D'). */
  displayLetter: McqOption;
  /**
   * Canonical database option letter ('A', 'B', 'C', 'D') corresponding to
   * `option_a`..`option_d` and `question_keys.correct_option`.
   * ALWAYS send `originalKey` (never `displayLetter`) to `save_answer`.
   */
  originalKey: McqOption;
  /** Plain-text option content. */
  text: string;
  /** Optional short-lived signed image URL for this option. */
  imageUrl?: string | null;
}

/**
 * 32-bit FNV-1a hash turning `${shuffleSeed}:${questionId}` into an unsigned
 * 32-bit integer seed so each question in an attempt receives its own stable,
 * deterministic option permutation.
 */
function hashSeedAndQuestion(shuffleSeed: number, questionId: string): number {
  const input = `${shuffleSeed}:${questionId}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Mulberry32 deterministic PRNG returning floats in [0, 1).
 */
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically shuffles a question's four options for a given attempt
 * `shuffleSeed` and `questionId`:
 *
 * 1. Derives a per-question 32-bit seed via FNV-1a(`${shuffleSeed}:${questionId}`).
 * 2. Runs a Fisher-Yates shuffle with Mulberry32 over the canonical option
 *    entries `[{ originalKey: 'A', text: option_a }, ...]`.
 * 3. Assigns top-to-bottom `displayLetter` labels `'A' | 'B' | 'C' | 'D'` while
 *    preserving each entry's `originalKey`.
 *
 * Because this function is pure and deterministic:
 * - Tapping an option saves `option.originalKey` to `attempt_answers`.
 * - Reloading or switching devices reconstructs the exact same order and
 *   highlights the button where `option.originalKey === savedSelectedOption`.
 * - Post-close review reconstructs the same display order so "Your answer"
 *   and "Correct answer" match the letters the student saw during the exam.
 */
export function buildShuffledOptions(
  shuffleSeed: number,
  questionId: string,
  options: {
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    option_a_image_url?: string | null;
    option_b_image_url?: string | null;
    option_c_image_url?: string | null;
    option_d_image_url?: string | null;
  }
): ShuffledDisplayOption[] {
  const pool: Array<{
    originalKey: McqOption;
    text: string;
    imageUrl: string | null;
  }> = [
    {
      originalKey: "A",
      text: options.option_a,
      imageUrl: options.option_a_image_url ?? null,
    },
    {
      originalKey: "B",
      text: options.option_b,
      imageUrl: options.option_b_image_url ?? null,
    },
    {
      originalKey: "C",
      text: options.option_c,
      imageUrl: options.option_c_image_url ?? null,
    },
    {
      originalKey: "D",
      text: options.option_d,
      imageUrl: options.option_d_image_url ?? null,
    },
  ];

  const nextRandom = createMulberry32(
    hashSeedAndQuestion(shuffleSeed, questionId)
  );

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom() * (i + 1));
    const itemI = pool[i];
    const itemJ = pool[j];
    if (itemI && itemJ) {
      pool[i] = itemJ;
      pool[j] = itemI;
    }
  }

  return pool.map((entry, index) => ({
    displayLetter: DISPLAY_LETTERS[index] ?? "A",
    originalKey: entry.originalKey,
    text: entry.text,
    ...(entry.imageUrl ? { imageUrl: entry.imageUrl } : {}),
  }));
}
