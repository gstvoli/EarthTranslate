import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { formatPronunciation, pronunciationLanguages, type PronunciationLanguage, type PronunciationTarget } from "../lib/pronunciation";

type Props = {
  target: PronunciationTarget | null;
  readingLanguage: PronunciationLanguage;
  voiceRevision: number;
  delay?: number;
  emptyHint?: string;
};

export function WrittenPronunciation({ target, readingLanguage, voiceRevision, delay = 0, emptyHint }: Props) {
  const { text, language } = target ?? {};
  const key = JSON.stringify([text, language, voiceRevision]);
  const [pronunciation, setPronunciation] = useState<{ key: string; phonetics?: string; hint?: string }>();

  useEffect(() => {
    if (!text || !language) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setPronunciation({ key, hint: "Preparando pronúncia aproximada..." });
      void invoke<string>("manage_piper", { action: "pronunciation", language, text })
        .then((phonetics) => {
          if (active) setPronunciation({ key, phonetics });
        })
        .catch((reason) => {
          if (!active) return;
          const message = String(reason);
          const missingVoice = message.includes("Instale uma voz Piper") || message.includes("Instale a voz japonesa");
          const voice = language === "ja" ? "a voz japonesa" : "uma voz";
          setPronunciation({
            key,
            hint: missingVoice
              ? `Para ver a pronúncia offline, instale ${voice} nas configurações.`
              : "Não foi possível gerar a pronúncia aproximada. Confira as vozes nas configurações.",
          });
        });
    }, delay);
    return () => { active = false; window.clearTimeout(timer); };
  }, [key, text, language, delay]);

  const current = pronunciation?.key === key ? pronunciation : undefined;
  const phonetics = current?.phonetics;
  const value = useMemo(
    () => phonetics && language ? formatPronunciation(phonetics, language, readingLanguage) : "",
    [phonetics, language, readingLanguage],
  );
  const hint = target
    ? current?.hint ?? (phonetics !== undefined ? "Pronúncia aproximada indisponível para este texto." : undefined)
    : emptyHint;
  if (!value && !hint) return null;

  return (
    <p className="written-pronunciation" role="status" title="Leitura aproximada. Sílabas tônicas em maiúsculas.">
      {value ? (
        <>Pronúncia aproximada ({pronunciationLanguages.find((profile) => profile.value === readingLanguage)?.label}): <span lang={readingLanguage}>{value}</span></>
      ) : hint}
    </p>
  );
}
