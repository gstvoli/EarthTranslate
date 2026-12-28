"""Gerenciador experimental de vozes Piper para Windows.

Requer Python 3.10+ de 64 bits. Nenhuma instalação acontece sem o comando install.
"""

import argparse
import base64
from collections import OrderedDict
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.request
import venv


REVISION = "7e394cbe8861b97c4b4bccbae60f2ce57dcd916f"
BASE_URL = f"https://huggingface.co/rhasspy/piper-voices/resolve/{REVISION}"
VOICES = {
    "pt": ("pt/pt_BR/cadu/medium/pt_BR-cadu-medium", 63221984,
           "d5a662e3f606d5a49dd29ba9ce90c304ae45dd9543f8b0c773bcb0de282499de"),
    "en": ("en/en_US/lessac/medium/en_US-lessac-medium", 63201294,
           "5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f"),
    "ja": ("ja/ja_JP/hi_fi_captain/medium/ja_JP-hi_fi_captain-medium", 76753841,
           "03353b7ccece261223ad74de482eb7fcc7477214eae481e4202350529082258c"),
    "he": ("he/he_IL/saspeech/medium/he_IL-saspeech-medium", 63221984,
           "45a5fe1f4dc027fdd39d3a2ce80242580f234ae6319b6e8c67f6966e4cc4fe23"),
}
PHONETIC_VOICES = {
    "en": "en-us", "pt": "pt-br", "es": "es",
    "fr": "fr", "de": "de", "it": "it",
}


def data_dir():
    if os.name != "nt" or not os.environ.get("LOCALAPPDATA"):
        raise RuntimeError("O gerenciamento de vozes requer Windows e LOCALAPPDATA.")
    return Path(os.environ["LOCALAPPDATA"]) / "EarthTranslate" / "piper"


def model_paths(root, language):
    name = VOICES[language][0].split("/")[-1]
    return root / "voices" / language / f"{name}.onnx", root / "voices" / language / f"{name}.onnx.json"


def download(url, target, expected_size=None, expected_hash=None, on_progress=None):
    digest = hashlib.sha256()
    count = 0
    request = urllib.request.Request(url, headers={"User-Agent": "EarthTranslate-Piper/1"})
    with urllib.request.urlopen(request, timeout=60) as response, target.open("wb") as output:
        while chunk := response.read(1024 * 1024):
            count += len(chunk)
            # Limit config downloads as well as model downloads.
            if count > (expected_size if expected_size is not None else 1024 * 1024):
                raise ValueError("O arquivo baixado é maior que o esperado.")
            digest.update(chunk)
            output.write(chunk)
            if on_progress is not None:
                on_progress(count, expected_size)
    if expected_size is not None and count != expected_size:
        raise ValueError("O arquivo baixado está incompleto.")
    if expected_hash is not None and digest.hexdigest() != expected_hash:
        raise ValueError("A integridade do modelo de voz não foi confirmada.")


def install(root, languages, json_progress=False):
    def progress(language, phase, message, percent=None):
        if json_progress:
            print(json.dumps({
                "language": language,
                "phase": phase,
                "message": message,
                "percent": percent,
            }), flush=True)
        else:
            print(message, flush=True)

    language = languages[0]
    runtime = root / "runtime"
    python = runtime / "Scripts" / "python.exe"
    if not python.is_file():
        progress(language, "prepare", "Preparando ambiente Python isolado...")
        venv.create(runtime, with_pip=True)
    # O japonês requer pyopenjtalk-plus, incluindo seu dicionário.
    package = "piper-tts[ja]==1.9.0" if "ja" in languages else "piper-tts==1.9.0"
    message = "Instalando o motor Piper e as dependências"
    if "ja" in languages:
        message += " (incluindo o dicionário japonês)"
    progress(language, "dependencies", message + "...")
    subprocess.run(
        [str(python), "-m", "pip", "install", "--only-binary=:all:", package],
        check=True, stdout=sys.stderr if json_progress else None,
    )
    for language in languages:
        path, size, checksum = VOICES[language]
        model, config = model_paths(root, language)
        model.parent.mkdir(parents=True, exist_ok=True)
        progress(language, "download", f"Baixando modelo de voz {language.upper()}...", 0)
        with tempfile.TemporaryDirectory(prefix="download-", dir=model.parent) as tmp:
            tmpdir = Path(tmp)
            new_model, new_config = tmpdir / model.name, tmpdir / config.name
            def report_download(current, total):
                percent = min(100, int(current * 100 / total))
                progress(language, "download", f"Baixando modelo de voz {language.upper()}...", percent)

            download(f"{BASE_URL}/{path}.onnx", new_model, size, checksum, report_download)
            progress(language, "verify", "Validando e instalando o modelo...")
            download(f"{BASE_URL}/{path}.onnx.json", new_config)
            # Conferir o JSON antes de substituir uma instalação existente.
            with new_config.open(encoding="utf-8") as file:
                json.load(file)
            new_config.replace(config)
            new_model.replace(model)
        progress(language, "complete", f"Voz {language.upper()} instalada.", 100)


def remove(root, languages):
    for language in languages:
        model, config = model_paths(root, language)
        for path in (model, config):
            if path.is_file():
                path.unlink()
        print(f"Arquivos da voz {language.upper()} removidos.")


def speak(root, language, text, as_base64=False):
    model, config = model_paths(root, language)
    python = root / "runtime" / "Scripts" / "python.exe"
    if not model.is_file() or not config.is_file() or not python.is_file():
        raise RuntimeError(f"Voz {language.upper()} não instalada. Execute install {language}.")
    if not text.strip():
        raise ValueError("Informe um texto para reproduzir.")
    # Texto por stdin: não aparece na linha de comando do processo.
    with tempfile.TemporaryDirectory(prefix="earthtranslate-speech-") as directory:
        output = Path(directory) / "speech.wav"
        subprocess.run(
            [str(python), "-m", "piper_tts", "--model", str(model), "--output-file", str(output)],
            input=text.encode("utf-8"), check=True,
            env={**os.environ, "PYTHONUTF8": "1"},
        )
        if as_base64:
            print(base64.b64encode(output.read_bytes()).decode("ascii"))
        else:
            import winsound
            winsound.PlaySound(str(output), winsound.SND_FILENAME)


def voice_worker(root, source=sys.stdin, output=sys.stdout):
    """Mantém até dois modelos em memória enquanto o aplicativo estiver aberto."""
    from io import BytesIO
    import wave
    from piper_tts import PiperVoice

    loaded = OrderedDict()
    espeak_phonemizer = None
    hebrew_phonemizer = None
    for line in source:
        try:
            request = json.loads(line)
            language = request.get("language")
            text = request.get("text", "")
            operation = request.get("operation", "speak")
            if operation not in ("speak", "pronunciation"):
                raise ValueError("Operação de voz não suportada.")
            if language not in (VOICES if operation == "speak" else (*PHONETIC_VOICES, "ja", "he")):
                raise ValueError("Idioma de voz não suportado.")
            if not isinstance(text, str) or not text.strip() or len(text.encode("utf-8")) > 20_000:
                raise ValueError("Informe um texto de até 20.000 bytes para ouvir.")
            if operation == "pronunciation":
                if language == "ja":
                    try:
                        import pyopenjtalk
                    except ImportError as error:
                        raise RuntimeError(
                            "Instale a voz japonesa nas configurações para gerar a pronúncia offline."
                        ) from error
                    result = {"pronunciation": pyopenjtalk.g2p(text, kana=True), "format": "kana"}
                else:
                    if language == "he":
                        if hebrew_phonemizer is None:
                            from piper_tts.phonemize_hebrew import HebrewPhonemizer
                            hebrew_phonemizer = HebrewPhonemizer()
                        parts = hebrew_phonemizer.phonemize(text)
                    else:
                        if espeak_phonemizer is None:
                            from piper_tts.phonemize_espeak import ESPEAK_DATA_DIR, EspeakPhonemizer
                            espeak_phonemizer = EspeakPhonemizer(ESPEAK_DATA_DIR)
                        parts = espeak_phonemizer.phonemize(PHONETIC_VOICES[language], text)
                    result = {"pronunciation": " ".join("".join(part).strip() for part in parts).strip(), "format": "ipa"}
                print(json.dumps(result), file=output, flush=True)
                continue
            model, config = model_paths(root, language)
            if not model.is_file() or not config.is_file():
                raise ValueError(f"Voz {language.upper()} não instalada. Instale-a nas configurações.")
            if language not in loaded:
                if len(loaded) >= 2:
                    loaded.popitem(last=False)
                loaded[language] = PiperVoice.load(str(model))
            loaded.move_to_end(language)
            buffer = BytesIO()
            with wave.open(buffer, "wb") as wav:
                loaded[language].synthesize_wav(text, wav)
            result = {"audio": base64.b64encode(buffer.getvalue()).decode("ascii")}
        except Exception as error:
            result = {"error": str(error)}
        print(json.dumps(result), file=output, flush=True)


def main():
    if sys.version_info < (3, 10):
        raise RuntimeError("Instale Python 3.10 ou superior para usar o Piper.")
    parser = argparse.ArgumentParser(description="Instala, remove e testa vozes Piper locais.")
    actions = parser.add_subparsers(dest="action", required=True)
    for action in ("install", "remove"):
        command = actions.add_parser(action)
        command.add_argument("languages", nargs="+", choices=VOICES)
        if action == "install":
            command.add_argument("--progress-json", action="store_true")
    listing = actions.add_parser("list")
    listing.add_argument("--json", action="store_true")
    actions.add_parser("worker")
    play = actions.add_parser("speak")
    play.add_argument("language", choices=VOICES)
    play.add_argument("text", nargs="?", default="")
    play.add_argument("--stdin", action="store_true")
    play.add_argument("--base64", action="store_true")
    args = parser.parse_args()
    root = data_dir()
    if args.action == "install":
        install(root, args.languages, args.progress_json)
    elif args.action == "worker":
        voice_worker(root)
    elif args.action == "remove":
        remove(root, args.languages)
    elif args.action == "speak":
        speak(root, args.language, sys.stdin.read() if args.stdin else args.text, args.base64)
    else:
        statuses = {}
        for language in VOICES:
            model, config = model_paths(root, language)
            statuses[language] = model.is_file() and config.is_file()
        if args.json:
            print(json.dumps(statuses))
        else:
            for language, installed in statuses.items():
                status = "instalada" if installed else "não instalada"
                print(f"{language.upper()}: {status}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Erro: {error}", file=sys.stderr)
        sys.exit(1)
