import { useEffect, useState } from "react";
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
  const key = JSON.stringify([text, language, readingLanguage, voiceRevision]);
  const [pronunciation, setPronunciation] = useState<{ key: string; value: string; hint: string }>();

  useEffect(() => {
    if (!text || !language) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setPronunciation({ key, value: "", hint: "Preparando pronúncia aproximada..." });
      void invoke<string>("manage_piper", { action: "pronunciation", language, text })
        .then((result) => {
          if (!active) return;
          const value = formatPronunciation(result, language, readingLanguage);
          setPronunciation({ key, value, hint: value ? "" : "Pronúncia aproximada indisponível para este texto." });
        })
        .catch((reason) => {
          if (!active) return;
          const message = String(reason);
          const missingVoice = message.includes("Instale uma voz Piper") || message.includes("Instale a voz japonesa");
          const voice = language === "ja" ? "a voz japonesa" : "uma voz";
          setPronunciation({
            key, value: "",
            hint: missingVoice
              ? `Para ver a pronúncia offline, instale ${voice} nas configurações.`
              : "Não foi possível gerar a pronúncia aproximada. Confira as vozes nas configurações.",
          });
        });
    }, delay);
    return () => { active = false; window.clearTimeout(timer); };
  }, [key, text, language, readingLanguage, delay]);

  const current = pronunciation?.key === key ? pronunciation : undefined;
  const hint = target ? current?.hint : emptyHint;
  if (!current?.value && !hint) return null;

  return (
    <p className="written-pronunciation" role="status" title="Leitura aproximada. Sílabas tônicas em maiúsculas.">
      {current?.value ? (
        <>Pronúncia aproximada ({pronunciationLanguages.find(({ value }) => value === readingLanguage)?.label}): <span lang={readingLanguage}>{current.value}</span></>
      ) : hint}
    </p>
  );
}
