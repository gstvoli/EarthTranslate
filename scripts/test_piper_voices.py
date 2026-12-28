import hashlib
import io
import json
from pathlib import Path
import tempfile
import sys
import types
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

import piper_voices


class VoiceManagerTests(unittest.TestCase):
    def test_voice_paths_are_confined_to_language_directory(self):
        for language in piper_voices.VOICES:
            model, config = piper_voices.model_paths(Path("voices-root"), language)
            self.assertEqual(model.parent, Path("voices-root") / "voices" / language)
            self.assertEqual(config.name, model.name + ".json")

    def test_download_verifies_size_and_hash(self):
        contents = b"test model"
        digest = hashlib.sha256(contents).hexdigest()
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "model"
            progress = []
            with patch("urllib.request.urlopen", return_value=io.BytesIO(contents)):
                piper_voices.download("https://example.org/model", output, len(contents), digest,
                                      lambda current, total: progress.append((current, total)))
            self.assertEqual(output.read_bytes(), contents)
            self.assertEqual(progress, [(len(contents), len(contents))])
            with patch("urllib.request.urlopen", return_value=io.BytesIO(contents)):
                with self.assertRaises(ValueError):
                    piper_voices.download("https://example.org/model", output, len(contents), "0" * 64)

    def test_install_reports_stages_and_download_percentage(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            python = root / "runtime" / "Scripts" / "python.exe"
            python.parent.mkdir(parents=True)
            python.touch()

            def fake_download(url, target, expected_size=None, expected_hash=None, on_progress=None):
                if on_progress:
                    on_progress(1, 2)
                target.write_text("{}" if url.endswith(".json") else "model")

            messages = io.StringIO()
            with patch("subprocess.run") as run, \
                 patch.object(piper_voices, "download", side_effect=fake_download) as download:
                with redirect_stdout(messages):
                    piper_voices.install(root, ["he"], json_progress=True)
            events = [json.loads(line) for line in messages.getvalue().splitlines()]
            self.assertEqual([event["phase"] for event in events],
                             ["dependencies", "download", "download", "verify", "complete"])
            self.assertEqual(events[2]["percent"], 50)
            self.assertIsNone(events[3]["percent"])
            self.assertTrue(all(event["language"] == "he" for event in events))
            self.assertEqual(run.call_args.args[0][-1], "piper-tts==1.9.0")
            self.assertTrue(download.call_args_list[0].args[0].endswith("/he_IL-saspeech-medium.onnx"))
            self.assertTrue(all(file.is_file() for file in piper_voices.model_paths(root, "he")))

    def test_remove_only_deletes_selected_voice_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for language in ("he", "en"):
                for file in piper_voices.model_paths(root, language):
                    file.parent.mkdir(parents=True, exist_ok=True)
                    file.write_text("test")
            piper_voices.remove(root, ["he"])
            self.assertFalse(any(file.exists() for file in piper_voices.model_paths(root, "he")))
            self.assertTrue(all(file.exists() for file in piper_voices.model_paths(root, "en")))

    def test_worker_reuses_models_and_limits_cache(self):
        loads = []

        class FakeVoice:
            @staticmethod
            def load(path):
                loads.append(Path(path).name)
                return FakeVoice()

            def synthesize_wav(self, text, wav):
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(22050)
                wav.writeframes(b"\0\0")

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for language in piper_voices.VOICES:
                for file in piper_voices.model_paths(root, language):
                    file.parent.mkdir(parents=True, exist_ok=True)
                    file.touch()
            requests = [{"language": lang, "text": "test"} for lang in ("pt", "pt", "en", "ja", "he", "pt")]
            requests[4]["text"] = "שלום"
            source = io.StringIO("".join(json.dumps(request) + "\n" for request in requests))
            output = io.StringIO()
            with patch.dict(sys.modules, {"piper_tts": types.SimpleNamespace(PiperVoice=FakeVoice)}):
                piper_voices.voice_worker(root, source, output)
            self.assertEqual(len(loads), 5)
            self.assertEqual(loads[3], "he_IL-saspeech-medium.onnx")
            self.assertEqual(loads[0], loads[-1])
            self.assertEqual(len(output.getvalue().splitlines()), 6)
            self.assertTrue(all("audio" in json.loads(line) for line in output.getvalue().splitlines()))

    def test_worker_reports_missing_hebrew_voice(self):
        source = io.StringIO(json.dumps({"language": "he", "text": "שלום"}) + "\n")
        output = io.StringIO()
        with tempfile.TemporaryDirectory() as directory, \
             patch.dict(sys.modules, {"piper_tts": types.SimpleNamespace(PiperVoice=object)}):
            piper_voices.voice_worker(Path(directory), source, output)
        self.assertIn("Voz HE não instalada", json.loads(output.getvalue())["error"])

    def test_worker_provides_written_pronunciation_without_a_voice_model(self):
        class FakePhonemizer:
            def __init__(self, data_dir):
                pass

            def phonemize(self, language, text):
                self.asserted = (language, text)
                return [["θ", "ˈ", "ɔ", "ː", "t"]]

        modules = {
            "piper_tts": types.SimpleNamespace(PiperVoice=object),
            "piper_tts.phonemize_espeak": types.SimpleNamespace(
                ESPEAK_DATA_DIR="test", EspeakPhonemizer=FakePhonemizer,
            ),
            "pyopenjtalk": types.SimpleNamespace(g2p=lambda text, kana: "ニホンゴ"),
        }
        requests = [
            {"operation": "pronunciation", "language": "en", "text": "thought"},
            {"operation": "pronunciation", "language": "ja", "text": "日本語"},
            {"operation": "pronunciation", "language": "xx", "text": "test"},
        ]
        source = io.StringIO("".join(json.dumps(request) + "\n" for request in requests))
        output = io.StringIO()
        with tempfile.TemporaryDirectory() as directory, patch.dict(sys.modules, modules):
            piper_voices.voice_worker(Path(directory), source, output)
        responses = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(responses[0]["pronunciation"], "θˈɔːt")
        self.assertEqual(responses[1]["pronunciation"], "ニホンゴ")
        self.assertIn("error", responses[2])

    def test_hebrew_pronunciation_reuses_the_built_in_phonemizer(self):
        calls = []

        class FakeHebrewPhonemizer:
            def __init__(self):
                calls.append("init")

            def phonemize(self, text):
                calls.append(text)
                return [list("ʃˈalom")]

        modules = {
            "piper_tts": types.SimpleNamespace(PiperVoice=object),
            "piper_tts.phonemize_hebrew": types.SimpleNamespace(HebrewPhonemizer=FakeHebrewPhonemizer),
        }
        request = {"operation": "pronunciation", "language": "he", "text": "שלום"}
        source = io.StringIO((json.dumps(request) + "\n") * 2)
        output = io.StringIO()
        with tempfile.TemporaryDirectory() as directory, patch.dict(sys.modules, modules):
            piper_voices.voice_worker(Path(directory), source, output)
        self.assertEqual(calls, ["init", "שלום", "שלום"])
        self.assertEqual(
            [json.loads(line) for line in output.getvalue().splitlines()],
            [{"pronunciation": "ʃˈalom", "format": "ipa"}] * 2,
        )


if __name__ == "__main__":
    unittest.main()
