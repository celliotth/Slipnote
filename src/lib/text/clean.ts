/**
 * Tidy what people type or say before it becomes a note or a to-do: drop spoken filler ("um", "okay so"),
 * fix common typing slips and capitalise. Deterministic and safe to run on any text; the AI step (when
 * configured) handles spelling beyond this list.
 */

const FIXES: Record<string, string> = {
  laudry: "laundry", lanudry: "laundry", laundy: "laundry", laundary: "laundry", landry: "laundry", laundrey: "laundry",
  laundy_: "laundry", dishwaher: "dishwasher", dishwaser: "dishwasher", disheswasher: "dishwasher",
  teh: "the", hte: "the", tha: "that", taht: "that", adn: "and", nad: "and", fo: "of", ot: "to", si: "is", ti: "it",
  recieve: "receive", thier: "their", theyre: "they're", youre: "you're", definately: "definitely", definatly: "definitely",
  tommorow: "tomorrow", tomorow: "tomorrow", tommorrow: "tomorrow", tomarrow: "tomorrow", wensday: "Wednesday",
  wednsday: "Wednesday", thrusday: "Thursday", firday: "Friday", saterday: "Saturday", mondy: "Monday",
  groceires: "groceries", grocerys: "groceries", gorceries: "groceries", apointment: "appointment",
  appointmnet: "appointment", appoinment: "appointment", dentst: "dentist", docter: "doctor", doctr: "doctor",
  vaccum: "vacuum", vaccuum: "vacuum", vacum: "vacuum", garabage: "garbage", garbadge: "garbage", trahs: "trash",
  thrash: "trash", dgos: "dogs", feeed: "feed", hoemwork: "homework", homwork: "homework", wich: "which",
  becuase: "because", becasue: "because", beacuse: "because", wiht: "with", whit: "with", abotu: "about",
  alot: "a lot", untill: "until", seperate: "separate", occured: "occurred", tonite: "tonight", tonihgt: "tonight",
  dont: "don't", cant: "can't", wont: "won't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", wasnt: "wasn't",
  couldnt: "couldn't", shouldnt: "shouldn't", wouldnt: "wouldn't", havent: "haven't", hasnt: "hasn't",
  arent: "aren't", werent: "weren't", im: "I'm", ive: "I've", thats: "that's", whats: "what's", lets: "let's",
};

// "tha ti" is "that I" typed with the letters swapped; the single-word fix would give "that it".
const PHRASES: [RegExp, string][] = [
  [/\bthat ti\b/gi, "that I"],
  [/\btha ti\b/gi, "that I"],
  [/\bdish washer\b/gi, "dishwasher"],
  [/\bto day\b/gi, "today"],
  [/\bto morrow\b/gi, "tomorrow"],
];

// Spoken filler that adds nothing to a written note.
const FILLER_WORDS = /\b(?:u+m+|u+h+|e+r+m*|a+h+m+|h+m+|m+h*m+|uh-huh)\b,?/gi;
const FILLER_PHRASES = /(?:^|[\s,])(?:you know|i mean|sort of like|kind of like)(?=[\s,.!?]|$)/gi;
const LEADING_FILLER =
  /^(?:(?:ok(?:ay)?|so|well|alright|all right|anyway|anyways|yeah|yep|right|like|basically|actually|hey|oh)\b[,.]?\s+)+/i;
const SENTENCE_LEADING_FILLER =
  /([.!?]\s+)(?:(?:ok(?:ay)?|so|well|alright|all right|anyway|anyways|yeah|right|basically|oh)\b[,.]?\s+)+/gi;

function keepCase(original: string, fixed: string): string {
  if (/^[A-Z]/.test(original) && /^[a-z]/.test(fixed)) return fixed[0]!.toUpperCase() + fixed.slice(1);
  return fixed;
}

export function removeFillers(text: string): string {
  let t = text;
  t = t.replace(FILLER_WORDS, " ").replace(/\s{2,}/g, " ");
  t = t.replace(FILLER_PHRASES, " ");
  t = t.replace(/,\s*like\s*,/gi, ",");
  t = t.replace(/\b(\w+)(\s+\1\b)+/gi, "$1"); // stutters: "the the trash" -> "the trash"
  t = t.replace(SENTENCE_LEADING_FILLER, "$1");
  t = t.replace(/(^|\n)\s*/g, "$1").replace(LEADING_FILLER, "");
  return t;
}

export function fixTypos(text: string): string {
  let t = text;
  for (const [re, to] of PHRASES) t = t.replace(re, (m) => keepCase(m, to));
  t = t.replace(/\b[A-Za-z]+\b/g, (w) => {
    const fixed = FIXES[w.toLowerCase()];
    return fixed ? keepCase(w, fixed) : w;
  });
  t = t.replace(/\bi\b(?=\s|'|,|\.|!|\?|$)/g, "I").replace(/\bi'(m|ll|ve|d)\b/g, "I'$1");
  return t;
}

function tidySpacing(text: string): string {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?=[A-Za-z])/g, "$1 ")
    .replace(/,\s*,+/g, ",")
    .replace(/^[\s,;:.-]+/, "")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

function capitalise(text: string): string {
  return text
    .replace(/^(\s*[-*•]\s*)?([a-z])/, (_, bullet = "", ch: string) => bullet + ch.toUpperCase())
    .replace(/([.!?]\s+)([a-z])/g, (_, p: string, ch: string) => p + ch.toUpperCase())
    .replace(/(\n)([a-z])/g, (_, p: string, ch: string) => p + ch.toUpperCase());
}

/** Fix typing slips and capitalise. Pass `{ spoken: true }` to also drop filler words. */
export function tidyText(text: string, opts: { spoken?: boolean } = {}): string {
  let t = text;
  if (opts.spoken) t = removeFillers(t);
  t = fixTypos(t);
  return capitalise(tidySpacing(t));
}

/** A short to-do title: tidied and without a trailing full stop. */
export function tidyTitle(text: string, opts: { spoken?: boolean } = {}): string {
  return tidyText(text, opts).replace(/[.]+$/, "").trim();
}
