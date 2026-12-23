// Transcript cues: counted from what the user said. Wording patterns are not
// evidence of deception either; they only point at what to ask about next.

const HEDGES = [
  'honestly',
  'to be honest',
  'trust me',
  'believe me',
  'i think',
  'i guess',
  'basically',
  'kind of',
  'sort of',
  'i mean',
  'literally',
  'um',
  'uh',
];

const STOP = new Set(
  'the a an and or but to of in on at for is it i you we he she they was were be been that this with my your our as so do did not no yes'.split(
    ' ',
  ),
);

export type RepeatedPhrase = { phrase: string; count: number };

export type TranscriptCues = {
  words: number;
  hedges: { word: string; count: number }[];
  topRepeat: RepeatedPhrase | null;
};

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function analyzeTranscript(userTexts: string[]): TranscriptCues {
  const all = userTexts.join(' ');
  const tokens = words(all);
  const joined = ` ${tokens.join(' ')} `;

  const hedges = HEDGES.map((h) => ({
    word: h,
    count: joined.split(` ${h} `).length - 1,
  }))
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count);

  // Most-repeated two-word phrase that isn't only stop words, e.g. "in the" x4
  // is filtered but "the money" x3 is kept.
  const counts = new Map<string, number>();
  for (let i = 0; i + 1 < tokens.length; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (STOP.has(a) && STOP.has(b)) continue;
    const key = `${a} ${b}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let topRepeat: RepeatedPhrase | null = null;
  for (const [phrase, count] of counts) {
    if (count >= 2 && (!topRepeat || count > topRepeat.count)) {
      topRepeat = { phrase, count };
    }
  }

  return { words: tokens.length, hedges, topRepeat };
}
