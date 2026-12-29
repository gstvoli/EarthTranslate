import { languageOptions } from "../lib/languages";

type Props = {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  allowDetection?: boolean;
};

export function LanguageSelect({ value, onChange, label, allowDetection = false }: Props) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {allowDetection && <option value="auto">Detectar idioma</option>}
      {languageOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select>
  );
}
