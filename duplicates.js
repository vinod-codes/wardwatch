// WardWatch duplicate detection.
// Two reports are "possible duplicates" when they are in the same ward,
// the same category, and their text (title + description) is similar.
// Similarity is Jaccard similarity over normalised word tokens —
// plain string overlap, no ML, no embeddings, no external service.

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "in", "on", "at", "of", "to",
  "and", "or", "for", "with", "near", "by", "from", "it", "its", "this",
  "that", "there", "here", "please", "very", "much", "has", "have", "had",
  "been", "also", "not", "no", "road", "area", "street",
]);

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function jaccard(a, b) {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const w of setA) if (setB.has(w)) overlap++;
  return overlap / (setA.size + setB.size - overlap);
}

// Similarity between two reports (0..1).
function textSimilarity(reportA, reportB) {
  const tokensA = tokenize(`${reportA.title || ""} ${reportA.description || ""}`);
  const tokensB = tokenize(`${reportB.title || ""} ${reportB.description || ""}`);
  return jaccard(tokensA, tokensB);
}

const DUPLICATE_THRESHOLD = 0.45;

// Find the best-matching earlier report, or null. Only compares reports
// in the same ward and category that are not already resolved.
function findDuplicate(candidate, existingReports) {
  let best = null;
  let bestScore = 0;
  for (const other of existingReports) {
    if (other.ward.toLowerCase() !== String(candidate.ward).toLowerCase()) continue;
    if (other.category !== candidate.category) continue;
    if (other.status === "resolved") continue;
    const score = textSimilarity(candidate, other);
    if (score > bestScore) {
      bestScore = score;
      best = other;
    }
  }
  if (best && bestScore >= DUPLICATE_THRESHOLD) {
    return { duplicateOf: best.id, similarity: Math.round(bestScore * 100) / 100, matchedTitle: best.title };
  }
  return null;
}

module.exports = { tokenize, jaccard, textSimilarity, findDuplicate, DUPLICATE_THRESHOLD };
