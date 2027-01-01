// Turns the text Nova is speaking into mouth shapes over time.
//
// The mouth shapes are the 15 Oculus visemes, and the closing rules follow the lipsync in
// AI Video Call by bentay85 (MIT, https://github.com/bentay85/AI-Video-Call). That app reads
// phoneme timings from its own speech engine. Browser voices don't report phonemes, so here the
// sounds are estimated from the spelling and re-synchronised on every word the voice announces.

export const SILENCE = "sil";

const SECONDS_PER_UNIT = 0.075; // one consonant at rate 1
const COMMA_PAUSE = 0.18;
const SENTENCE_PAUSE = 0.4;

const CONSONANT = 0.9;
const VOWEL = 1.5;

// Common words whose spelling misleads the rules below.
const WORDS = {
  a: "aa", i: "aa I", the: "TH aa", of: "aa FF", to: "DD U", do: "DD U", you: "I U", your: "I O RR",
  are: "aa RR", was: "U aa SS", were: "U RR", what: "U aa DD", who: "aa U", one: "U aa nn", once: "U aa nn SS",
  two: "DD U", said: "SS E DD", says: "SS E SS", have: "aa FF", give: "kk I FF", live: "RR I FF", love: "RR aa FF",
  some: "SS aa PP", come: "kk aa PP", done: "DD aa nn", none: "nn aa nn", they: "TH E I",
  there: "TH E RR", their: "TH E RR", where: "U E RR", could: "kk U DD", would: "U U DD", should: "CH U DD",
  people: "PP I PP RR", eight: "E I DD", hour: "aa U RR", hours: "aa U RR SS", eye: "aa I", i_m: "aa I PP",
  nova: "nn O FF aa", he: "aa I", she: "CH I", we: "U I", me: "PP I", be: "PP I", no: "nn O", so: "SS O", go: "kk O",
  my: "PP aa I", by: "PP aa I", hi: "aa I", hello: "aa E RR O", okay: "O kk E I", ok: "O kk E I"
};

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

// Longest spellings first within each list; `$` marks the end of a word, `^` its start.
const RULES = [
  ["ought", "O DD"], ["aught", "O DD"], ["ough$", "O"], ["tion", "CH nn"], ["sion", "CH nn"], ["ture$", "CH RR"],
  ["eigh", "E I"], ["igh", "aa I"], ["tch", "CH"], ["dge", "CH"], ["ould", "U DD"],
  ["^kn", "nn"], ["^wr", "RR"], ["^ps", "SS"], ["mb$", "PP"], ["que$", "kk"],
  ["th", "TH"], ["sh", "CH"], ["ch", "CH"], ["ph", "FF"], ["wh", "U"], ["ck", "kk"], ["ng", "nn"], ["qu", "kk U"], ["gh", ""],
  ["ee", "I"], ["ea", "I"], ["ie", "I"], ["ei", "E I"], ["ey$", "I"], ["oo", "U"], ["ou", "aa U"], ["ow$", "O"], ["ow", "aa U"],
  ["oi", "O I"], ["oy", "O I"], ["oa", "O"], ["ai", "E I"], ["ay", "E I"], ["au", "O"], ["aw", "O"], ["ew", "U"], ["ue$", "U"],
  ["er", "RR"], ["ir", "RR"], ["ur", "RR"], ["ar", "aa RR"], ["or", "O RR"], ["all", "O RR"],
  ["ce", "SS E"], ["ci", "SS I"], ["cy", "SS I"], ["^y", "I"], ["y$", "I"],
  ["a", "aa"], ["e", "E"], ["i", "I"], ["o", "O"], ["u", "aa"], ["y", "I"],
  ["b", "PP"], ["m", "PP"], ["p", "PP"], ["f", "FF"], ["v", "FF"], ["t", "DD"], ["d", "DD"], ["s", "SS"], ["z", "SS"],
  ["c", "kk"], ["k", "kk"], ["g", "kk"], ["q", "kk"], ["x", "kk SS"], ["j", "CH"], ["n", "nn"], ["l", "RR"], ["r", "RR"],
  ["w", "U"], ["h", ""]
].map(([spelling, shapes]) => ({
  letters: spelling.replace(/[\^$]/g, ""),
  atStart: spelling.startsWith("^"),
  atEnd: spelling.endsWith("$"),
  shapes: shapes ? shapes.split(" ") : []
}));
const LONG_VOWELS = { a: ["E", "I"], e: ["I"], i: ["aa", "I"], o: ["O"], u: ["U"], y: ["aa", "I"] };
const VOWEL_SHAPES = new Set(["aa", "E", "I", "O", "U"]);

function numberToWords(digits) {
  const value = Number(digits);
  if (digits.length > 1 && digits.startsWith("0")) return [...digits].map((d) => NUMBER_WORDS[d]);
  if (value < 20) return [NUMBER_WORDS[value]];
  if (value < 100) return [TENS[Math.floor(value / 10)], ...(value % 10 ? [NUMBER_WORDS[value % 10]] : [])];
  if (value < 1000) {
    return [NUMBER_WORDS[Math.floor(value / 100)], "hundred", ...(value % 100 ? numberToWords(String(value % 100)) : [])];
  }
  if (value >= 1100 && value < 10000 && value % 1000 >= 10) {
    return [...numberToWords(String(Math.floor(value / 100))), ...numberToWords(String(value % 100).padStart(2, "0"))];
  }
  if (value < 1e6) {
    return [...numberToWords(String(Math.floor(value / 1000))), "thousand", ...(value % 1000 ? numberToWords(String(value % 1000)) : [])];
  }
  return [...digits].map((d) => NUMBER_WORDS[d]);
}

function lettersToShapes(word) {
  const known = Object.hasOwn(WORDS, word) ? WORDS[word] : "";
  if (known) return known.split(" ");
  const shapes = [];
  let at = 0;
  // "make", "time", "note": the last e is silent and lengthens the vowel before it
  const silentE = /[aeiouy][^aeiouywx]e[sd]?$/.exec(word);
  while (at < word.length) {
    if (silentE && at === silentE.index && !/[aeiou]/.test(word[at - 1] || "")) {
      shapes.push(...LONG_VOWELS[word[at]]);
      at += 1;
      continue;
    }
    if (word[at] === "e" && at > 1 && at === word.length - 1 && shapes.some((shape) => VOWEL_SHAPES.has(shape))) break;
    const rule = RULES.find((entry) => word.startsWith(entry.letters, at)
      && (!entry.atStart || at === 0)
      && (!entry.atEnd || at + entry.letters.length === word.length));
    if (rule) shapes.push(...rule.shapes);
    at += rule ? rule.letters.length : 1;
  }
  return shapes;
}

/** The mouth shapes of one written word, as `{ shape, units }`, where a unit is a consonant's length. */
export function wordToVisemes(rawWord) {
  const plain = String(rawWord || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const parts = plain.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+|[a-z]+(?:['\u2019][a-z]+)?/g) || [];
  const shapes = parts.flatMap((part) => (/^\d/.test(part)
    ? numberToWords(part).flatMap(lettersToShapes)
    : lettersToShapes(part.replace(/['\u2019]/g, part.startsWith("i") && part.length === 3 ? "_" : ""))));
  const merged = [];
  for (const shape of shapes) {
    const units = VOWEL_SHAPES.has(shape) ? VOWEL : CONSONANT;
    if (merged.at(-1)?.shape === shape) {
      merged.at(-1).units = Math.max(merged.at(-1).units, units);
    } else {
      merged.push({ shape, units });
    }
  }
  return merged;
}

/** Follows one utterance. Times are in seconds, from any clock that only moves forward. */
export class VisemeTrack {
  constructor(text, { rate = 1, pace = 1, now = 0 } = {}) {
    this.pace = pace; // measured speed of this voice: above 1 is slower than estimated
    this.unitSeconds = SECONDS_PER_UNIT / Math.max(0.1, rate);
    this.words = [...String(text || "").matchAll(/\S+/g)].map((match) => {
      const visemes = wordToVisemes(match[0]);
      const ending = /[.!?:;]["')\]]*$/.test(match[0]) ? SENTENCE_PAUSE : /[,\u2014-]["')\]]*$/.test(match[0]) ? COMMA_PAUSE : 0;
      return {
        start: match.index,
        visemes,
        units: visemes.reduce((total, viseme) => total + viseme.units, 0),
        pause: ending / Math.max(0.1, rate)
      };
    });
    this.current = 0;
    this.startedAt = now;
    this.lastBoundary = null;
  }

  wordSeconds(word) {
    return word.units * this.unitSeconds * this.pace;
  }

  /** The voice has reached the word at `charIndex`. */
  reachedWord(charIndex, now) {
    let index = this.words.findIndex((word) => word.start > charIndex);
    index = (index < 0 ? this.words.length : index) - 1;
    if (index < 0 || (this.lastBoundary && index <= this.lastBoundary.index)) return;
    const previous = this.lastBoundary;
    if (previous && index === previous.index + 1) {
      const word = this.words[previous.index];
      if (!word.pause && word.units >= 2) {
        const measured = (now - previous.at) / (word.units * this.unitSeconds);
        this.pace += (Math.min(2, Math.max(0.5, measured)) - this.pace) * 0.25;
      }
    }
    this.lastBoundary = { index, at: now };
    this.current = index;
    this.startedAt = now;
  }

  /** The mouth shape at `now`. */
  shapeAt(now) {
    while (this.current < this.words.length) {
      const word = this.words[this.current];
      let left = now - this.startedAt;
      for (const viseme of word.visemes) {
        left -= viseme.units * this.unitSeconds * this.pace;
        if (left < 0) return viseme.shape;
      }
      // A voice that announces its words decides when the next one starts.
      if (this.lastBoundary || left < word.pause) return SILENCE;
      this.startedAt += this.wordSeconds(word) + word.pause;
      this.current += 1;
    }
    return SILENCE;
  }
}
