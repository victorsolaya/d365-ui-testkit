/**
 * Folds a single character: lower case and without diacritics. Always returns exactly one character,
 * so that positions in the folded text match positions in the original text.
 */
const foldChar = (char: string): string => {
    const folded = char.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

    return folded.length === 1 ? folded : char.toLowerCase().length === 1 ? char.toLowerCase() : char;
};

/**
 * Lower cases the text and strips diacritics (á -> a, ñ -> n) while keeping the length of the text unchanged
 */
export const foldKeepLength = (text: string): string => Array.from(text.normalize("NFC"), foldChar).join("");

/**
 * Normalizes a text for tolerant comparisons: lower case, no diacritics, single spaces, no surrounding white space
 */
export const foldText = (text: string): string => foldKeepLength(text ?? "").replace(/\s+/g, " ").trim();

/**
 * Normalizes a label for comparisons. On top of foldText this ignores decorations such as trailing colons or required markers.
 */
export const foldLabel = (text: string): string => foldText(text).replace(/[\s:*]+$/g, "");

const levenshtein = (a: string, b: string): number => {
    if (a === b) {
        return 0;
    }

    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);

    for (let i = 1; i <= a.length; i++) {
        const current = [i];

        for (let j = 1; j <= b.length; j++) {
            current[j] = Math.min(
                previous[j] + 1,
                current[j - 1] + 1,
                previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        }

        previous = current;
    }

    return previous[b.length];
};

/**
 * Similarity of two texts between 0 (nothing in common) and 1 (equal), ignoring case and diacritics
 */
export const similarity = (a: string, b: string): number => {
    const left = foldText(a);
    const right = foldText(b);

    if (!left.length || !right.length) {
        return 0;
    }

    if (left === right) {
        return 1;
    }

    const editScore = 1 - levenshtein(left, right) / Math.max(left.length, right.length);
    const containsScore = (left.includes(right) || right.includes(left)) ? 0.75 : 0;

    const leftWords = new Set(left.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
    const rightWords = new Set(right.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
    const shared = [...leftWords].filter(w => rightWords.has(w)).length;
    const wordScore = shared ? (2 * shared) / (leftWords.size + rightWords.size) : 0;

    return Math.max(editScore, containsScore, wordScore);
};

/**
 * Finds the candidates which are most similar to the query, for "did you mean" hints
 *
 * @param query What the user typed
 * @param candidates Valid values
 * @param limit Maximum number of suggestions
 * @param threshold Minimum similarity of a suggestion
 */
export const suggest = (query: string, candidates: Array<string>, limit = 3, threshold = 0.45): Array<string> => {
    return [...new Set(candidates.filter(Boolean))]
        .map(candidate => ({ candidate, score: similarity(query, candidate) }))
        .filter(c => c.score >= threshold)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(c => c.candidate);
};

export const isGuid = (value: string): boolean => /^\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i.test((value ?? "").trim());

export const normalizeGuid = (value: string): string => (value ?? "").trim().replace(/[{}]/g, "").toLowerCase();

/** Name of the environment variable with the sign in data of a user of the website */
export const portalVariable = (part: "USERNAME" | "PASSWORD", user?: string): string => `D365_UI_TEST_PORTAL_${part}${user ? `_${foldText(user).toUpperCase().replace(/[^A-Z0-9]+/g, "_")}` : ""}`;
