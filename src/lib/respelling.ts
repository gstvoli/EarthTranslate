import { toKatakana, toRomaji } from "wanakana";

// Grafias aproximadas, não uma conversão fonética exata. Ordem: PT, EN, ES, FR, DE, IT.
const spellings: Record<string, readonly string[]> = {
  a: ["a", "ah", "a", "a", "a", "a"],
  ɑ: ["a", "ah", "a", "a", "a", "a"],
  ɐ: ["a", "uh", "a", "a", "a", "a"],
  æ: ["é", "a", "a", "è", "ä", "è"],
  ɒ: ["ó", "o", "o", "o", "o", "o"],
  e: ["ê", "ay", "e", "é", "e", "é"],
  ɛ: ["é", "eh", "e", "è", "ä", "è"],
  ə: ["a", "uh", "a", "eu", "e", "a"],
  ɜ: ["â", "ur", "e", "eu", "ö", "e"],
  ʌ: ["â", "uh", "a", "a", "a", "a"],
  i: ["i", "ee", "i", "i", "i", "i"],
  ɪ: ["i", "ih", "i", "i", "i", "i"],
  o: ["ô", "oh", "o", "o", "o", "ó"],
  ɔ: ["ó", "aw", "o", "o", "o", "ò"],
  u: ["u", "oo", "u", "ou", "u", "u"],
  ʊ: ["u", "oo", "u", "ou", "u", "u"],
  ɯ: ["u", "oo", "u", "ou", "u", "u"],
  y: ["i", "yoo", "i", "u", "ü", "i"],
  ʏ: ["i", "yoo", "i", "u", "ü", "i"],
  ø: ["ê", "ur", "e", "eu", "ö", "e"],
  œ: ["é", "ur", "e", "eu", "ö", "e"],
  eɪ: ["êi", "ay", "ei", "éï", "ei", "ei"],
  aɪ: ["ai", "eye", "ai", "aï", "ai", "ai"],
  oʊ: ["ôu", "oh", "ou", "o", "ou", "ou"],
  əʊ: ["ôu", "oh", "ou", "o", "ou", "ou"],
  aʊ: ["au", "ow", "au", "aou", "au", "au"],
  ɔɪ: ["ói", "oy", "oi", "oï", "oi", "oi"],
  ɪə: ["ia", "eer", "ia", "ieur", "ia", "ia"],
  eə: ["éa", "air", "ea", "è", "äa", "ea"],
  ʊə: ["ua", "oor", "ua", "oua", "ua", "ua"],
  p: ["p", "p", "p", "p", "p", "p"],
  b: ["b", "b", "b", "b", "b", "b"],
  t: ["t", "t", "t", "t", "t", "t"],
  d: ["d", "d", "d", "d", "d", "d"],
  k: ["k", "k", "k", "k", "k", "c"],
  ɡ: ["g", "g", "g", "g", "g", "g"],
  g: ["g", "g", "g", "g", "g", "g"],
  f: ["f", "f", "f", "f", "f", "f"],
  v: ["v", "v", "v", "v", "w", "v"],
  s: ["s", "s", "s", "s", "ss", "s"],
  z: ["z", "z", "s", "z", "s", "s"],
  ʃ: ["x", "sh", "sh", "ch", "sch", "sc"],
  ʒ: ["j", "zh", "y", "j", "sch", "gi"],
  tʃ: ["tch", "ch", "ch", "tch", "tsch", "ci"],
  dʒ: ["dj", "j", "y", "dj", "dsch", "gi"],
  ts: ["ts", "ts", "ts", "ts", "z", "z"],
  dz: ["dz", "dz", "ds", "dz", "ds", "z"],
  θ: ["t", "th", "z", "s", "t", "t"],
  ð: ["d", "th", "d", "z", "d", "d"],
  h: ["r", "h", "j", "h", "h", "h"],
  x: ["rr", "kh", "j", "r", "ch", "h"],
  ç: ["rr", "hy", "j", "ch", "ch", "hi"],
  ɣ: ["g", "g", "g", "g", "g", "g"],
  β: ["v", "v", "b", "v", "w", "v"],
  ɸ: ["f", "f", "f", "f", "f", "f"],
  m: ["m", "m", "m", "m", "m", "m"],
  n: ["n", "n", "n", "n", "n", "n"],
  ŋ: ["ng", "ng", "ng", "ng", "ng", "ng"],
  ɲ: ["nh", "ny", "ñ", "gn", "nj", "gn"],
  l: ["l", "l", "l", "l", "l", "l"],
  ɫ: ["l", "l", "l", "l", "l", "l"],
  ʎ: ["lh", "ly", "ll", "li", "lj", "gli"],
  r: ["r", "r", "rr", "r", "r", "r"],
  ɾ: ["r", "r", "r", "r", "r", "r"],
  ɹ: ["r", "r", "r", "r", "r", "r"],
  ʁ: ["rr", "r", "r", "r", "r", "r"],
  ʀ: ["rr", "r", "r", "r", "r", "r"],
  j: ["i", "y", "i", "y", "j", "i"],
  w: ["u", "w", "u", "ou", "w", "u"],
  ʋ: ["v", "v", "v", "v", "w", "v"],
};

const latinLanguages = ["pt", "en", "es", "fr", "de", "it"];
const vowels = new Set("a ɑ ɐ æ ɒ e ɛ ə ɜ ʌ i ɪ o ɔ u ʊ ɯ y ʏ ø œ eɪ aɪ oʊ əʊ aʊ ɔɪ ɪə eə ʊə".split(" "));
const tokens = Object.keys(spellings).sort((a, b) => b.length - a.length);
const onsets = new Set("pl bl kl gl fl pr br tr dr kr gr fr vr sk sp st str spr skr spl kw gw kj gj nj mj hj rj".split(" "));
type Sound = { ipa: string; vowel: boolean; stress: boolean; long: boolean; nasal: boolean };

function parseWord(word: string): Sound[] | null {
  const sounds: Sound[] = [];
  let stress = false;
  let offset = 0;
  while (offset < word.length) {
    const char = word[offset];
    if (char === "ˈ") { stress = true; offset++; continue; }
    if ("ˌ.ʰʲʷ".includes(char)) { offset++; continue; }
    if (char === "ː" || char === "ˑ" || char === "\u0303") {
      const last = sounds[sounds.length - 1];
      if (!last) return null;
      if (char === "\u0303") last.nasal = true;
      else last.long = true;
      offset++;
      continue;
    }
    // Consoante silábica (como n̩ em button): inserir uma vogal reduzida.
    if (char === "\u0329") {
      const last = sounds.pop();
      if (!last || last.vowel) return null;
      sounds.push({ ipa: "ə", vowel: true, stress, long: false, nasal: false }, last);
      stress = false;
      offset++;
      continue;
    }
    const token = tokens.find((candidate) => word.startsWith(candidate, offset));
    if (!token) return null; // Nunca vazar IPA desconhecido ou inventar uma leitura parcial.
    const vowel = vowels.has(token);
    sounds.push({ ipa: token, vowel, stress: vowel && stress, long: false, nasal: false });
    if (vowel) stress = false;
    offset += token.length;
  }
  return sounds;
}

function syllables(sounds: Sound[]): Sound[][] {
  const nuclei = sounds.flatMap((sound, index) => sound.vowel ? [index] : []);
  if (!nuclei.length) return [sounds];
  const result: Sound[][] = [];
  let start = 0;
  for (let i = 1; i < nuclei.length; i++) {
    const previous = nuclei[i - 1];
    const current = nuclei[i];
    let boundary = current;
    for (let candidate = previous + 1; candidate < current; candidate++) {
      const cluster = sounds.slice(candidate, current).map((sound) => sound.ipa).join("");
      if (current - candidate === 1 || onsets.has(cluster)) {
        boundary = candidate;
        break;
      }
    }
    result.push(sounds.slice(start, boundary));
    start = boundary;
  }
  result.push(sounds.slice(start));
  return result;
}

const japaneseVowels: Record<string, string> = {
  a: "a", ɑ: "a", ɐ: "a", æ: "e", ɒ: "o", e: "e", ɛ: "e", ə: "a",
  ɜ: "a", ʌ: "a", i: "i", ɪ: "i", o: "o", ɔ: "o", u: "u", ʊ: "u",
  ɯ: "u", y: "yu", ʏ: "yu", ø: "e", œ: "e", eɪ: "ei", aɪ: "ai",
  oʊ: "oー", əʊ: "oー", aʊ: "au", ɔɪ: "oi", ɪə: "ia", eə: "ea", ʊə: "ua",
};
const japaneseConsonants: Record<string, string> = {
  ɡ: "g", ʃ: "sh", ʒ: "j", tʃ: "ch", dʒ: "j", ts: "ts", dz: "z",
  θ: "s", ð: "z", x: "h", ç: "h", ɣ: "g", β: "b", ɸ: "f", ŋ: "n",
  ɲ: "ny", ɫ: "r", l: "r", ʎ: "ry", ɾ: "r", ɹ: "r", ʁ: "r", ʀ: "r",
  j: "y", v: "b", ʋ: "b",
};

function japaneseConsonant(sound: Sound, final = false): string {
  const consonant = japaneseConsonants[sound.ipa] ?? sound.ipa;
  if (!final) return consonant;
  if (["m", "n", "ŋ"].includes(sound.ipa)) return "ン";
  return `${consonant}${["t", "d"].includes(consonant) ? "o" : "u"}`;
}

function renderJapanese(syllable: Sound[]): string {
  const nucleus = syllable.findIndex((sound) => sound.vowel);
  if (nucleus < 0) return toKatakana(syllable.map((sound) => japaneseConsonant(sound, true)).join(""));
  const onset = syllable.slice(0, nucleus);
  const vowel = syllable[nucleus];
  const prefix = onset.slice(0, -1).map((sound) => japaneseConsonant(sound, true)).join("");
  const last = onset.length ? japaneseConsonant(onset[onset.length - 1]) : "";
  let value = prefix + last + japaneseVowels[vowel.ipa];
  if (vowel.long && !value.endsWith("ー")) value += "ー";
  if (vowel.nasal) value += "ン";
  value += syllable.slice(nucleus + 1).map((sound) => japaneseConsonant(sound, true)).join("");
  return toKatakana(value);
}

function renderLatin(syllable: Sound[], language: string): string {
  const profile = latinLanguages.indexOf(language);
  if (profile < 0) return "";
  let value = syllable.map((sound, index) => {
    let spelling = spellings[sound.ipa][profile];
    if (sound.nasal && !["m", "n", "ŋ"].includes(syllable[index + 1]?.ipa)) {
      if (language === "pt" && ["a", "ɑ", "ɐ"].includes(sound.ipa)) spelling = "ã";
      else spelling += "n";
    }
    return spelling;
  }).join("");
  // Ajustes ortográficos: manter g forte antes de e/i em português e italiano.
  if (language === "pt") value = value.replace(/g(?=[eéiíê])/g, "gu");
  if (language === "it") value = value.replace(/g(?=[ei])/g, "gh").replace(/c(?=[ei])/g, "ch");
  if (syllable.some((sound) => sound.stress)) value = value.toLocaleUpperCase(language);
  return value;
}

/** IPA interno → leitura aproximada. Sílabas tônicas em maiúsculas; sons sem equivalente são aproximados. */
export function respellIpa(value: string, language: string): string {
  const normalized = value.normalize("NFD")
    // ç é um fonema IPA, embora também tenha decomposição ortográfica Unicode.
    .replace(/c\u0327/g, "ç")
    .replace(/[\u0361\u035c\u200d]/g, "")
    .replace(/\([a-z]{2,3}(?:-[a-z]+)?\)/g, "")
    .replace(/ɚ/g, "əɹ").replace(/ɝ/g, "ɜɹ")
    .replace(/[\/[\]]/g, "").trim();
  if (!normalized) return "";
  const parts = normalized.split(/([\s,;:!?。、「」\-]+)/u);
  const output: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (/^[\s,;:!?。、「」\-]+$/u.test(part)) { output.push(part); continue; }
    const sounds = parseWord(part);
    if (!sounds) return "";
    output.push(syllables(sounds).map((syllable) =>
      language === "ja" ? renderJapanese(syllable) : renderLatin(syllable, language),
    ).join(language === "ja" ? "" : "-"));
  }
  return output.join("").normalize("NFC").trim();
}

/** O OpenJTalk já fornece a leitura kana; romaji serve somente como etapa interna. */
export function respellKana(value: string, language: string): string {
  if (language === "ja") return value.trim();
  const romaji = toRomaji(value).toLowerCase();
  const japaneseTokens: Record<string, string> = {
    sh: "ʃ", ch: "tʃ", ts: "ts", j: "dʒ", r: "ɾ", y: "j", u: "ɯ",
  };
  const ipa = romaji.replace(/n['’]/g, "n").replace(/sh|ch|ts|[jryu]/g, (token) => japaneseTokens[token]);
  return respellIpa(ipa, language);
}
