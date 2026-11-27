/**
 * Normalises a predefined question->images mapping against a given
 * Max Questions / Max Images configuration.
 *
 * Rules enforced:
 *  - only questions q1...qMaxQ survive (anything beyond is orphaned)
 *  - only image numbers firstImg...maxImg survive. firstImg is 2 when Candidate
 *    Info Extraction is on, because 1.png is then the candidate information page
 *    and is no longer taggable to a question.
 *  - the same image may be tagged to several questions; only repeats within a
 *    single question are collapsed. The pool is firstImg...maxImg, so the number
 *    of distinct tagged images still cannot exceed Max Images
 *
 * Returns the cleaned mapping plus everything that had to be discarded, so the
 * caller can warn the user before applying a destructive configuration change.
 */
export const sanitizePredefinedMapping = (
  mapping: Record<string, number[]>,
  maxQ: number,
  maxImg: number,
  firstImg: number = 1
): { mapping: Record<string, number[]>; removedQuestions: number[]; removedImages: number[] } => {
  const cleaned: Record<string, number[]> = {};
  const removedQuestions: number[] = [];
  const removedImages: number[] = [];

  Object.keys(mapping || {})
    .map(key => ({ key, num: parseInt(key.replace(/^q/, ''), 10) }))
    .filter(q => Number.isFinite(q.num))
    .sort((a, b) => a.num - b.num)
    .forEach(({ key, num }) => {
      const images = Array.isArray(mapping[key]) ? mapping[key] : [];
      // The question slot no longer exists -> the whole row is orphaned.
      if (num < 1 || num > maxQ) {
        if (images.length) {
          removedQuestions.push(num);
          removedImages.push(...images);
        }
        return;
      }
      const kept: number[] = [];
      images.forEach(img => {
        if (!Number.isFinite(img) || img < firstImg || img > maxImg) {
          removedImages.push(img);
          return;
        }
        // A repeat inside the same question is noise, not a second tag.
        if (kept.includes(img)) return;
        kept.push(img);
      });
      if (kept.length) cleaned[key] = kept.sort((a, b) => a - b);
    });

  return {
    mapping: cleaned,
    removedQuestions,
    removedImages: Array.from(new Set(removedImages)).sort((a, b) => a - b),
  };
};
