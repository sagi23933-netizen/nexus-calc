# Hebrew → English movie subtitles (Android)

Pick a movie in Hebrew; the app listens to it on the phone and shows English subtitles in sync.
It can also save a copy of the movie with the subtitles burned in, or share them as an `.srt` file.

How it works: Silero VAD finds speech → Whisper large-v3-turbo (int8, sherpa-onnx) transcribes the
Hebrew → OPUS-MT tc-big he-en (ONNX Runtime) translates → Media3 plays and exports.
The models (1.4 GB) are downloaded from Hugging Face on first use; the movie never leaves the phone.

Build: `gradle :app:assembleRelease` with Gradle 8.14+ and `ANDROID_HOME` set (arm64 only; for an
emulator add `-Pabis=x86_64`). `PipelineTest` explains how to run the real models on a desktop.

OPUS-MT model by Helsinki-NLP, CC-BY 4.0.
