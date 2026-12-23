package com.granvia.folio;

import android.app.Activity;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.GenerationConfig;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;

import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

@CapacitorPlugin(name = "PiperTts")
public class PiperTtsPlugin extends Plugin {
    private static final String PREFS = "folio_pdf_library";
    private static final String TREE_URI = "tree_uri";
    private static final String VOICE_ARCHIVE = "vits-piper-es_ES-davefx-medium.tar.bz2";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService speechGenerator = Executors.newSingleThreadExecutor();
    private final AtomicInteger requestVersion = new AtomicInteger(0);
    private volatile OfflineTts tts;
    private volatile AudioTrack activeTrack;
    private volatile PluginCall activeCall;
    private volatile boolean voiceTestActive;
    private volatile long voiceTestStartedAt;
    private volatile long speechStartedAt;
    private volatile long preparationStartedAt;

    @PluginMethod
    public void prepare(PluginCall call) {
        preparationStartedAt = android.os.SystemClock.elapsedRealtime();
        publishSpeechProgress("Starting automatic DaveFX voice preparation", false);
        worker.execute(() -> {
            try {
                recordTtsStage("Preparing DaveFX voice engine in the background");
                ensureEngine();
                publishSpeechProgress("DaveFX voice ready", false);
                JSObject result = new JSObject();
                result.put("ready", true);
                call.resolve(result);
            } catch (OutOfMemoryError error) {
                publishSpeechProgress("Voice preparation failed: Android ran out of memory", false);
                FolioCrashReporter.writeReport(getContext(), "PIPER PREPARATION FAILED", error,
                        "Folio could not prepare the DaveFX voice engine.\\n");
                call.reject("Folio could not prepare the DaveFX voice engine because Android ran out of memory.");
            } catch (Exception error) {
                publishSpeechProgress("Voice preparation failed: " +
                        (error.getMessage() == null ? "unknown error" : error.getMessage()), false);
                FolioCrashReporter.writeReport(getContext(), "PIPER PREPARATION FAILED", error,
                        "Folio could not prepare the DaveFX voice engine.\\n");
                call.reject(error.getMessage() == null ? "Could not prepare the DaveFX voice engine." : error.getMessage());
            }
        });
    }

    @PluginMethod
    public void testVoice(PluginCall call) {
        final int request = requestVersion.incrementAndGet();
        voiceTestActive = true;
        voiceTestStartedAt = android.os.SystemClock.elapsedRealtime();
        worker.execute(() -> {
            String stage = "Starting DaveFX voice file diagnostic";
            try {
                File cachedRoot = new File(getContext().getFilesDir(), "folio-piper-davefx");
                File cachedModel = findFile(cachedRoot, ".onnx");
                File cachedTokens = findNamedFile(cachedRoot, "tokens.txt");
                File cachedEspeak = findNamedDirectory(cachedRoot, "espeak-ng-data");
                String archiveCheck;
                if (isVoiceCacheComplete(cachedRoot, cachedModel, cachedTokens, cachedEspeak)) {
                    archiveCheck = "Skipped full archive decompression: the previously verified app-private DaveFX cache is complete.";
                    publishVoiceTestProgress(1, "Using the verified voice cache", "Folio found the complete DaveFX model already extracted. It will not decompress the 81 MB archive again.", -1, 0, 0, 0);
                } else {
                    publishVoiceTestProgress(1, "Checking the voice archive", "The private cache is incomplete. Folio must verify the DaveFX archive before extracting it.", -1, 0, 0, 0);
                    recordTtsStage("Voice tester: verifying the compressed DaveFX archive");
                    archiveCheck = verifyVoiceArchive();
                }
                recordTtsStage("Voice tester: archive/cache passed; checking native engine");
                publishVoiceTestProgress(2, "Checking and preparing voice files", "The archive passed its decompression check. Folio is checking the private voice cache and will extract the model and language support files if needed.", -1, 0, 0, 0);
                OfflineTts engine = ensureEngine();
                stage = "Native engine initialised; generating Spanish diagnostic sentence";
                publishVoiceTestProgress(5, "Generating Spanish speech", "The native Piper engine is converting a short Spanish test sentence into audio samples. This stage uses the ONNX model on the phone.", -1, 0, 0, 0);
                recordTtsStage("Voice tester: generating test sentence with the DaveFX model");
                GenerationConfig generation = new GenerationConfig();
                generation.setSid(0);
                generation.setSpeed(1.0f);
                generation.setSilenceScale(0.2f);
                GeneratedAudio audio = engine.generateWithConfig("Hola, ¿cómo estás? Esta es una prueba de voz de Folio.", generation);
                if (audio == null || audio.getSamples() == null || audio.getSamples().length == 0) {
                    throw new IOException("The DaveFX model loaded but produced no audio samples.");
                }
                stage = "Speech generated; saving WAV test file";
                recordTtsStage("Voice tester: speech generated; samples: " + audio.getSamples().length +
                        "; sample rate: " + audio.getSampleRate() + "; saving WAV to Downloads");
                publishVoiceTestProgress(6, "Saving the audio file", "Speech was generated. Folio is converting the samples into a standard WAV file in Downloads/Folio Debug Reports/.", -1, 0, 0, 0);
                String audioName = saveVoiceTestWav(audio);
                String details = "Voice archive: " + VOICE_ARCHIVE + "\n" +
                        "Archive verification: " + archiveCheck + "\n" +
                        "Archive located in the previously selected PDF folder.\n" +
                        "Extracted model: " + findFile(new File(getContext().getFilesDir(), "folio-piper-davefx"), ".onnx") + "\n" +
                        "Generated samples: " + audio.getSamples().length + "\n" +
                        "Sample rate: " + audio.getSampleRate() + " Hz\n" +
                        "WAV test file: Downloads/" + audioName + "\n" +
                        "Result: archive extraction/cache validation, native engine initialisation and actual speech generation all passed.\n";
                FolioCrashReporter.writeReport(getContext(), "PIPER VOICE FILE TEST PASSED", null, details);
                JSObject result = new JSObject();
                result.put("success", true);
                result.put("message", "Voice test passed. The DaveFX model generated Spanish speech.");
                result.put("audioFile", "Downloads/" + audioName);
                publishVoiceTestProgress(7, "Test completed", "The archive, extracted files, native engine and generated Spanish audio all passed. The WAV test file has been saved.", -1, 0, 0, 0);
                call.resolve(result);
            } catch (OutOfMemoryError error) {
                publishVoiceTestProgress(8, "Test stopped: out of memory", "Android reported that Folio ran out of memory while " + stage.toLowerCase() + ". The diagnostic report will contain the failure details.", -1, 0, 0, 0);
                FolioCrashReporter.writeReport(getContext(), "PIPER VOICE FILE TEST FAILED", error,
                        "Diagnostic stage: " + stage + "\nVoice archive: " + VOICE_ARCHIVE + "\n");
                call.reject("Voice test ran out of memory while " + stage.toLowerCase() + ".");
            } catch (Exception error) {
                publishVoiceTestProgress(8, "Test failed", error.getMessage() == null ? "The diagnostic failed. Open the latest Folio debug report for details." : error.getMessage(), -1, 0, 0, 0);
                FolioCrashReporter.writeReport(getContext(), "PIPER VOICE FILE TEST FAILED", error,
                        "Diagnostic stage: " + stage + "\nVoice archive: " + VOICE_ARCHIVE + "\n");
                call.reject(error.getMessage() == null ? "DaveFX voice diagnostic failed." : error.getMessage());
            } finally {
                voiceTestActive = false;
            }
        });
    }

    private String verifyVoiceArchive() throws Exception {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        String savedTree = prefs.getString(TREE_URI, null);
        if (savedTree == null || savedTree.isEmpty()) {
            throw new IOException("Select your PDF folder first. Folio needs that folder to locate the DaveFX archive.");
        }
        Uri tree = Uri.parse(savedTree);
        Uri archive = findVoiceArchive(tree, DocumentsContract.getTreeDocumentId(tree), 0);
        if (archive == null) throw new IOException("Could not find " + VOICE_ARCHIVE + " in the selected folder.");
        long totalBytes = 0;
        long modelBytes = 0;
        long tokenBytes = 0;
        long espeakBytes = 0;
        int entries = 0;
        try (InputStream input = getContext().getContentResolver().openInputStream(archive)) {
            if (input == null) throw new IOException("Could not open the DaveFX archive.");
            try (TarArchiveInputStream tar = new TarArchiveInputStream(
                    new BZip2CompressorInputStream(new BufferedInputStream(input)))) {
                byte[] buffer = new byte[64 * 1024];
                TarArchiveEntry entry;
                while ((entry = tar.getNextTarEntry()) != null) {
                    entries++;
                    String name = entry.getName() == null ? "" : entry.getName().replace('\\', '/');
                    long entryBytes = 0;
                    int count;
                    long lastProgressAt = android.os.SystemClock.elapsedRealtime();
                    long lastProgressBytes = 0;
                    while ((count = tar.read(buffer)) != -1) {
                        entryBytes += count;
                        totalBytes += count;
                        long now = android.os.SystemClock.elapsedRealtime();
                        if (voiceTestActive && (entryBytes - lastProgressBytes >= 1024L * 1024L || now - lastProgressAt >= 500)) {
                            publishVoiceTestProgress(2, "Checking the compressed archive", "Decompressing and checking archive contents: " + name,
                                    entries, entryBytes, entry.getSize(), totalBytes);
                            lastProgressAt = now;
                            lastProgressBytes = entryBytes;
                        }
                        if (totalBytes > 1024L * 1024L * 1024L) {
                            throw new IOException("The DaveFX archive expands beyond Folio's 1 GB safety limit.");
                        }
                    }
                    String lower = name.toLowerCase(java.util.Locale.ROOT);
                    if (lower.endsWith(".onnx")) modelBytes += entryBytes;
                    if (lower.endsWith("tokens.txt")) tokenBytes += entryBytes;
                    if (lower.contains("espeak-ng-data/")) espeakBytes += entryBytes;
                }
            }
        } catch (IOException error) {
            throw new IOException("The DaveFX .tar.bz2 archive failed its full decompression check: " +
                    error.getMessage(), error);
        }
        if (entries == 0 || modelBytes < 50L * 1024L * 1024L ||
                tokenBytes < 500 || espeakBytes < 1024L * 1024L) {
            throw new IOException("The DaveFX archive is incomplete. Entries: " + entries +
                    "; ONNX bytes: " + modelBytes + "; tokens bytes: " + tokenBytes +
                    "; eSpeak data bytes: " + espeakBytes + ".");
        }
        return "Passed full decompression; " + entries + " entries; " + totalBytes +
                " extracted bytes; ONNX " + modelBytes + " bytes; tokens " + tokenBytes +
                " bytes; eSpeak data " + espeakBytes + " bytes";
    }

    private String saveVoiceTestWav(GeneratedAudio audio) throws IOException {
        float[] samples = audio.getSamples();
        int sampleRate = audio.getSampleRate();
        if (sampleRate <= 0) throw new IOException("Piper returned an invalid audio sample rate.");
        String fileName = "Folio-DaveFX-Voice-Test.wav";
        android.content.ContentValues values = new android.content.ContentValues();
        values.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(android.provider.MediaStore.Downloads.MIME_TYPE, "audio/wav");
        values.put(android.provider.MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/Folio Debug Reports/");
        values.put(android.provider.MediaStore.Downloads.IS_PENDING, 1);
        android.net.Uri uri = getContext().getContentResolver().insert(
                android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Android could not create the WAV test file in Downloads.");
        try (java.io.OutputStream output = getContext().getContentResolver().openOutputStream(uri, "w");
             java.io.DataOutputStream data = output == null ? null : new java.io.DataOutputStream(output)) {
            if (data == null) throw new IOException("Android could not open the WAV test file.");
            int dataBytes = samples.length * 2;
            data.writeBytes("RIFF");
            writeLittleEndianInt(data, 36 + dataBytes);
            data.writeBytes("WAVE");
            data.writeBytes("fmt ");
            writeLittleEndianInt(data, 16);
            writeLittleEndianShort(data, 1);
            writeLittleEndianShort(data, 1);
            writeLittleEndianInt(data, sampleRate);
            writeLittleEndianInt(data, sampleRate * 2);
            writeLittleEndianShort(data, 2);
            writeLittleEndianShort(data, 16);
            data.writeBytes("data");
            writeLittleEndianInt(data, dataBytes);
            for (float sample : samples) {
                float clamped = Math.max(-1.0f, Math.min(1.0f, sample));
                writeLittleEndianShort(data, Math.round(clamped * 32767.0f));
            }
            data.flush();
        } catch (Exception error) {
            getContext().getContentResolver().delete(uri, null, null);
            if (error instanceof IOException) throw (IOException) error;
            throw new IOException("Could not write the DaveFX WAV test file.", error);
        }
        android.content.ContentValues ready = new android.content.ContentValues();
        ready.put(android.provider.MediaStore.Downloads.IS_PENDING, 0);
        getContext().getContentResolver().update(uri, ready, null, null);
        return fileName;
    }

    private static void writeLittleEndianInt(java.io.DataOutputStream out, int value) throws IOException {
        out.writeByte(value & 0xff);
        out.writeByte((value >>> 8) & 0xff);
        out.writeByte((value >>> 16) & 0xff);
        out.writeByte((value >>> 24) & 0xff);
    }

    private static void writeLittleEndianShort(java.io.DataOutputStream out, int value) throws IOException {
        out.writeByte(value & 0xff);
        out.writeByte((value >>> 8) & 0xff);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.trim().isEmpty()) {
            call.reject("There is no text to read.");
            return;
        }
        final int request = requestVersion.incrementAndGet();
        final float speechSpeed = Math.max(0.7f, Math.min(1.3f, call.getFloat("speed", 1.0f)));
        activeCall = call;
        speechStartedAt = android.os.SystemClock.elapsedRealtime();
        publishSpeechProgress("Starting speech request", false);
        FolioCrashReporter.beginTtsAttempt(getContext(), request, VOICE_ARCHIVE);
        worker.execute(() -> {
            AudioTrack track = null;
            try {
                recordTtsStage("Piper checking cached voice files");
                OfflineTts engine = ensureEngine();
                if (request != requestVersion.get()) return;

                // Keep every sentence intact. Generate the next complete sentence
                // while Android plays the current one, avoiding artificial pauses
                // in the middle of a sentence without building one huge paragraph waveform.
                java.util.List<String> chunks = splitSpeechText(text);
                if (chunks.isEmpty()) throw new IOException("There is no readable text in this paragraph.");
                recordTtsStage("Piper prepared " + chunks.size() + " complete sentence chunks; paragraph characters: " + text.length());
                Future<GeneratedAudio> pendingAudio = speechGenerator.submit(() -> generateSpeech(engine, chunks.get(0), 1, chunks.size(), speechSpeed));
                for (int i = 0; i < chunks.size() && request == requestVersion.get(); i++) {
                    GeneratedAudio audio = pendingAudio.get();
                    if (request != requestVersion.get()) break;
                    if (i + 1 < chunks.size()) {
                        final int nextIndex = i + 1;
                        pendingAudio = speechGenerator.submit(() ->
                                generateSpeech(engine, chunks.get(nextIndex), nextIndex + 1, chunks.size(), speechSpeed));
                    }
                    track = playGeneratedAudio(audio, request, track);
                    audio = null;
                }

                if (request == requestVersion.get()) {
                    JSObject result = new JSObject();
                    result.put("finished", true);
                    FolioCrashReporter.finishTtsAttempt(getContext(),
                            "Speech playback completed successfully. Generated and played " + chunks.size() +
                            " complete sentence chunks instead of splitting sentences into short fragments.", null);
                    call.resolve(result);
                } else {
                    FolioCrashReporter.finishTtsAttempt(getContext(), "Speech stopped before all chunks were played.", null);
                }
            } catch (OutOfMemoryError error) {
                if (request == requestVersion.get()) {
                    publishSpeechProgress("Speech could not start: phone memory is insufficient", false);
                    Log.e("FolioPiper", "Out of memory during offline Piper narration", error);
                    try {
                        FolioCrashReporter.finishTtsAttempt(getContext(),
                                "Android ran out of memory while generating a short speech chunk.", error);
                    } catch (Throwable ignored) {}
                    call.reject("Folio ran out of memory while preparing speech. Try again with a shorter paragraph.");
                }
            } catch (Exception error) {
                if (request == requestVersion.get()) {
                    publishSpeechProgress("Speech could not start: " + (error.getMessage() == null ? "unknown error" : error.getMessage()), false);
                    Log.e("FolioPiper", "Offline Piper narration failed", error);
                    FolioCrashReporter.finishTtsAttempt(
                            getContext(),
                            "Offline Piper narration did not complete. Voice archive expected: " + VOICE_ARCHIVE,
                            error
                    );
                    call.reject(error.getMessage() == null ? "Offline Piper narration failed." : error.getMessage());
                }
            } finally {
                if (track != null) {
                    try { track.pause(); } catch (Exception ignored) {}
                    try { track.flush(); } catch (Exception ignored) {}
                    try { track.release(); } catch (Exception ignored) {}
                }
                if (activeTrack == track) activeTrack = null;
                if (activeCall == call) activeCall = null;
            }
        });
    }

    private GeneratedAudio generateSpeech(OfflineTts engine, String text, int chunkNumber, int totalChunks, float speed) throws Exception {
        GenerationConfig generation = new GenerationConfig();
        generation.setSid(0);
        generation.setSpeed(speed);
        generation.setSilenceScale(0.2f);
        String stage = "Generating speech audio for chunk " + chunkNumber + " of " + totalChunks +
                " (" + text.length() + " characters)";
        publishSpeechProgress(stage, false);
        FolioCrashReporter.setTtsStage(getContext(), stage);
        GeneratedAudio audio = engine.generateWithConfig(text, generation);
        if (audio == null || audio.getSamples() == null || audio.getSamples().length == 0) {
            throw new IOException("Piper did not produce speech audio for a text chunk.");
        }
        return audio;
    }

    private AudioTrack playGeneratedAudio(
            GeneratedAudio audio, int request, AudioTrack existingTrack) throws Exception {
        if (request != requestVersion.get()) return existingTrack;
        float[] samples = audio.getSamples();
        int sampleRate = audio.getSampleRate();
        AudioTrack track = existingTrack;
        if (track == null) {
            int minBuffer = AudioTrack.getMinBufferSize(
                    sampleRate,
                    AudioFormat.CHANNEL_OUT_MONO,
                    AudioFormat.ENCODING_PCM_16BIT
            );
            if (minBuffer <= 0) throw new IOException("Android could not initialise audio playback.");
            FolioCrashReporter.setTtsStage(getContext(), "Android AudioTrack initialising");
            track = new AudioTrack(
                    AudioManager.STREAM_MUSIC,
                    sampleRate,
                    AudioFormat.CHANNEL_OUT_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    Math.max(minBuffer, 8192),
                    AudioTrack.MODE_STREAM
            );
            if (track.getState() != AudioTrack.STATE_INITIALIZED) {
                track.release();
                throw new IOException("Android could not initialise the audio output.");
            }
            activeTrack = track;
            track.play();
        }

        publishSpeechProgress("Reading aloud", true);
        FolioCrashReporter.setTtsStage(getContext(),
                "Playing generated chunk; audio samples: " + samples.length +
                "; sample rate: " + sampleRate);
        final int chunkSize = 4096;
        short[] pcm = new short[Math.min(chunkSize, samples.length)];
        int offset = 0;
        while (offset < samples.length && request == requestVersion.get()) {
            int count = Math.min(pcm.length, samples.length - offset);
            for (int i = 0; i < count; i++) {
                float value = Math.max(-1.0f, Math.min(1.0f, samples[offset + i]));
                pcm[i] = (short) Math.round(value * 32767.0f);
            }
            int written = 0;
            while (written < count && request == requestVersion.get()) {
                int n = track.write(pcm, written, count - written);
                if (n < 0) throw new IOException("Audio playback failed (" + n + ").");
                written += n;
            }
            offset += count;
        }
        // Return from this method before generating the next chunk so this
        // chunk's large float waveform can be reclaimed by the garbage collector.
        return track;
    }

    private static java.util.List<String> splitSpeechText(String input) {
        java.util.ArrayList<String> result = new java.util.ArrayList<>();
        if (input == null) return result;
        String cleaned = input.replaceAll("\\s+", " ").trim();
        if (cleaned.isEmpty()) return result;

        // Each generated audio unit is one complete sentence. Do not impose a
        // character limit: splitting a long sentence creates unnatural pauses.
        java.text.BreakIterator sentenceIterator =
                java.text.BreakIterator.getSentenceInstance(java.util.Locale.forLanguageTag("es-ES"));
        sentenceIterator.setText(cleaned);
        int start = sentenceIterator.first();
        for (int end = sentenceIterator.next(); end != java.text.BreakIterator.DONE;
                start = end, end = sentenceIterator.next()) {
            String sentence = cleaned.substring(start, end).trim();
            if (!sentence.isEmpty()) result.add(sentence);
        }
        // Defensive fallback for any trailing text not returned by the iterator.
        if (result.isEmpty()) result.add(cleaned);
        return result;
    }

    @PluginMethod
    public void stop(PluginCall call) {
        requestVersion.incrementAndGet();
        AudioTrack track = activeTrack;
        if (track != null) {
            try { track.pause(); } catch (Exception ignored) {}
            try { track.flush(); } catch (Exception ignored) {}
        }
        PluginCall pending = activeCall;
        activeCall = null;
        if (pending != null) {
            FolioCrashReporter.finishTtsAttempt(getContext(), "Speech stopped by the user.", null);
            JSObject result = new JSObject();
            result.put("stopped", true);
            pending.resolve(result);
        }
        call.resolve();
    }

    private synchronized OfflineTts ensureEngine() throws Exception {
        if (tts != null) return tts;

        recordTtsStage("Checking whether the DaveFX voice is already extracted");
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        String savedTree = prefs.getString(TREE_URI, null);
        if (savedTree == null || savedTree.isEmpty()) {
            throw new IOException("Select your PDF folder first. Folio will look for the DaveFX voice in that same folder.");
        }

        recordTtsStage("Checking app-private voice folder");
        File modelRoot = new File(getContext().getFilesDir(), "folio-piper-davefx");
        File model = findFile(modelRoot, ".onnx");
        File tokens = findNamedFile(modelRoot, "tokens.txt");
        File phonemeData = findNamedDirectory(modelRoot, "espeak-ng-data");

        recordTtsStage("Checking cached ONNX model, tokens, eSpeak data and extraction-complete marker");
        if (!isVoiceCacheComplete(modelRoot, model, tokens, phonemeData)) {
            recordTtsStage("Voice cache is missing or incomplete; deleting partial files before extracting again");
            deleteTree(modelRoot);
            if (!modelRoot.mkdirs() && !modelRoot.isDirectory()) {
                throw new IOException("Folio could not create its private Piper voice folder.");
            }
            recordTtsStage("Searching selected PDF folder and subfolders for " + VOICE_ARCHIVE);
            Uri archive = findVoiceArchive(Uri.parse(savedTree), DocumentsContract.getTreeDocumentId(Uri.parse(savedTree)), 0);
            if (archive == null) {
                throw new IOException("Folio could not find " + VOICE_ARCHIVE + " in your selected PDF folder.");
            }
            recordTtsStage("Voice archive found; opening archive from selected folder");
            try (InputStream input = getContext().getContentResolver().openInputStream(archive)) {
                if (input == null) throw new IOException("Folio could not open the DaveFX voice archive.");
                recordTtsStage("Extracting compressed DaveFX voice archive into app storage");
                extractTarBz2(input, modelRoot);
            }
            recordTtsStage("Archive extraction finished; checking model and support-file integrity");
            model = findFile(modelRoot, ".onnx");
            tokens = findNamedFile(modelRoot, "tokens.txt");
            phonemeData = findNamedDirectory(modelRoot, "espeak-ng-data");
            if (!isVoiceFilesValid(model, tokens, phonemeData)) {
                throw new IOException("The DaveFX archive extraction finished but its ONNX model, tokens.txt or eSpeak data is incomplete or too small.");
            }
            File marker = new File(modelRoot, ".voice-extraction-complete");
            try (FileOutputStream output = new FileOutputStream(marker)) {
                output.write("DaveFX Piper voice extraction completed successfully.\\n".getBytes(java.nio.charset.StandardCharsets.UTF_8));
                output.getFD().sync();
            }
            recordTtsStage("Voice extraction verified and marked complete; model bytes: " + model.length() +
                    "; tokens bytes: " + tokens.length() + "; eSpeak data bytes: " + directorySize(phonemeData));
        }

        recordTtsStage("Validating complete voice cache before native engine creation");
        if (!isVoiceCacheComplete(modelRoot, model, tokens, phonemeData)) {
            throw new IOException("The DaveFX voice cache failed its integrity check. Folio will not pass incomplete files to Piper.");
        }

        recordTtsStage("Preparing Piper VITS model configuration");
        OfflineTtsVitsModelConfig vits = new OfflineTtsVitsModelConfig();
        vits.setModel(model.getAbsolutePath());
        vits.setTokens(tokens.getAbsolutePath());
        vits.setDataDir(phonemeData.getAbsolutePath());

        OfflineTtsModelConfig modelConfig = new OfflineTtsModelConfig();
        modelConfig.setVits(vits);
        modelConfig.setNumThreads(2);
        modelConfig.setDebug(true);

        OfflineTtsConfig config = new OfflineTtsConfig();
        config.setModel(modelConfig);
        config.setMaxNumSentences(1);
        // The voice is extracted to app-private files, not packaged Android assets.
        recordTtsStage("Creating native Piper ONNX engine; this may use substantial memory");
        tts = new OfflineTts(null, config);
        recordTtsStage("Native Piper ONNX engine initialised successfully");
        return tts;
    }

    private static boolean isVoiceCacheComplete(File root, File model, File tokens, File phonemeData) {
        File marker = new File(root, ".voice-extraction-complete");
        return marker.isFile() && isVoiceFilesValid(model, tokens, phonemeData);
    }

    private static boolean isVoiceFilesValid(File model, File tokens, File phonemeData) {
        return model != null && model.isFile() && model.length() >= 50L * 1024L * 1024L
                && tokens != null && tokens.isFile() && tokens.length() >= 500
                && phonemeData != null && phonemeData.isDirectory()
                && directorySize(phonemeData) >= 1024L * 1024L;
    }

    private static long directorySize(File directory) {
        if (directory == null || !directory.isDirectory()) return 0;
        long total = 0;
        File[] children = directory.listFiles();
        if (children == null) return 0;
        for (File child : children) {
            if (child.isDirectory()) total += directorySize(child);
            else if (child.isFile()) total += child.length();
        }
        return total;
    }

    private void recordTtsStage(String stage) {
        Runtime runtime = Runtime.getRuntime();
        long usedMb = (runtime.totalMemory() - runtime.freeMemory()) / (1024L * 1024L);
        long maxMb = runtime.maxMemory() / (1024L * 1024L);
        long freeSystemMb = 0;
        try {
            android.app.ActivityManager manager =
                    (android.app.ActivityManager) getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE);
            if (manager != null) {
                android.app.ActivityManager.MemoryInfo info = new android.app.ActivityManager.MemoryInfo();
                manager.getMemoryInfo(info);
                freeSystemMb = info.availMem / (1024L * 1024L);
            }
        } catch (Exception ignored) {
        }
        FolioCrashReporter.setTtsStage(getContext(),
                stage + " | App memory used: " + usedMb + " MB; app heap limit: " + maxMb +
                " MB; system memory available: " + freeSystemMb + " MB");
        publishSpeechProgress(stage, false);
        if (voiceTestActive) {
            int step = 2;
            String title = "Preparing the voice files";
            String lower = stage.toLowerCase(java.util.Locale.ROOT);
            if (lower.contains("native") || lower.contains("piper vits model configuration")) { step = 4; title = "Loading the native Piper engine"; }
            else if (lower.contains("generating test sentence") || lower.contains("speech audio")) { step = 5; title = "Generating Spanish speech"; }
            else if (lower.contains("saving wav") || lower.contains("saving wav")) { step = 6; title = "Saving the audio file"; }
            else if (lower.contains("validat") || lower.contains("integrity") || lower.contains("cache")) { step = 3; title = "Validating extracted files"; }
            publishVoiceTestProgress(step, title, stage + " | App memory: " + usedMb + "/" + maxMb + " MB; available phone memory: " + freeSystemMb + " MB", -1, 0, 0, 0);
        }
    }

    private void publishSpeechProgress(String stage, boolean playing) {
        if (activeCall == null && preparationStartedAt <= 0) return;
        long startedAt = activeCall != null ? speechStartedAt : preparationStartedAt;
        JSObject event = new JSObject();
        event.put("stage", stage == null ? "Preparing speech" : stage);
        event.put("playing", playing);
        event.put("elapsedMs", Math.max(0, android.os.SystemClock.elapsedRealtime() - startedAt));
        notifyListeners("speechProgress", event);
    }

    private void publishVoiceTestProgress(int step, String title, String detail,
            int entryNumber, long entryBytes, long expectedBytes, long totalBytes) {
        if (!voiceTestActive) return;
        Runtime runtime = Runtime.getRuntime();
        long usedMb = (runtime.totalMemory() - runtime.freeMemory()) / (1024L * 1024L);
        long maxMb = runtime.maxMemory() / (1024L * 1024L);
        long availableMb = 0;
        try {
            android.app.ActivityManager manager = (android.app.ActivityManager) getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE);
            if (manager != null) {
                android.app.ActivityManager.MemoryInfo info = new android.app.ActivityManager.MemoryInfo();
                manager.getMemoryInfo(info);
                availableMb = info.availMem / (1024L * 1024L);
            }
        } catch (Exception ignored) {}
        JSObject event = new JSObject();
        event.put("step", step);
        event.put("totalSteps", 7);
        event.put("title", title);
        event.put("detail", detail == null ? "" : detail);
        event.put("elapsedMs", Math.max(0, android.os.SystemClock.elapsedRealtime() - voiceTestStartedAt));
        event.put("entryNumber", entryNumber);
        event.put("entryBytes", entryBytes);
        event.put("expectedBytes", expectedBytes);
        event.put("totalBytes", totalBytes);
        event.put("appMemoryMb", usedMb);
        event.put("heapLimitMb", maxMb);
        event.put("availableMemoryMb", availableMb);
        notifyListeners("voiceTestProgress", event);
    }

    private Uri findVoiceArchive(Uri treeUri, String parentId, int depth) throws Exception {
        if (depth > 20) return null;
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId);
        String[] projection = {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE
        };
        try (Cursor cursor = getContext().getContentResolver().query(children, projection, null, null, null)) {
            if (cursor == null) return null;
            int idCol = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameCol = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeCol = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_MIME_TYPE);
            while (cursor.moveToNext()) {
                String id = cursor.getString(idCol);
                String name = cursor.getString(nameCol);
                String mime = cursor.getString(mimeCol);
                if (name == null || name.startsWith(".")) continue;
                if (VOICE_ARCHIVE.equalsIgnoreCase(name)) {
                    return DocumentsContract.buildDocumentUriUsingTree(treeUri, id);
                }
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    Uri found = findVoiceArchive(treeUri, id, depth + 1);
                    if (found != null) return found;
                }
            }
        }
        return null;
    }

    private void extractTarBz2(InputStream source, File destination) throws IOException {
        String base = destination.getCanonicalPath() + File.separator;
        long totalBytes = 0;
        int entryNumber = 0;
        try (TarArchiveInputStream tar = new TarArchiveInputStream(
                new BZip2CompressorInputStream(new BufferedInputStream(source)))) {
            byte[] buffer = new byte[64 * 1024];
            while (true) {
                recordTtsStage("Reading next entry from the compressed DaveFX archive; extracted so far: " +
                        totalBytes + " bytes across " + entryNumber + " entries");
                TarArchiveEntry entry = tar.getNextTarEntry();
                if (entry == null) break;
                entryNumber++;
                String name = entry.getName();
                recordTtsStage("Inspecting archive entry " + entryNumber + ": " +
                        (name == null ? "(unnamed)" : name) + "; declared size: " + entry.getSize() +
                        " bytes; extracted so far: " + totalBytes + " bytes");
                if (name == null || name.isEmpty() || name.startsWith("/") || name.contains("\\")) {
                    throw new IOException("The DaveFX archive contains an unsafe file path.");
                }
                File output = new File(destination, name);
                String canonical = output.getCanonicalPath();
                if (!canonical.startsWith(base) && !canonical.equals(destination.getCanonicalPath())) {
                    throw new IOException("The DaveFX archive contains an unsafe file path.");
                }
                if (entry.isSymbolicLink() || entry.isLink()) continue;
                if (entry.isDirectory()) {
                    if (!output.mkdirs() && !output.isDirectory()) throw new IOException("Could not extract voice folder.");
                    continue;
                }
                if (!entry.isFile()) continue;
                File parent = output.getParentFile();
                if (parent != null && !parent.mkdirs() && !parent.isDirectory()) {
                    throw new IOException("Could not create a voice model folder.");
                }
                recordTtsStage("Writing archive entry " + entryNumber + ": " + name +
                        "; expected size: " + entry.getSize() + " bytes");
                long entryBytes = 0;
                long lastProgressAt = android.os.SystemClock.elapsedRealtime();
                long lastProgressBytes = 0;
                try (FileOutputStream out = new FileOutputStream(output)) {
                    int count;
                    while ((count = tar.read(buffer)) != -1) {
                        totalBytes += count;
                        entryBytes += count;
                        long now = android.os.SystemClock.elapsedRealtime();
                        if (voiceTestActive && (entryBytes - lastProgressBytes >= 1024L * 1024L || now - lastProgressAt >= 500)) {
                            publishVoiceTestProgress(2, "Extracting the voice model", "Writing " + name + " to Folio's private app storage.",
                                    entryNumber, entryBytes, entry.getSize(), totalBytes);
                            lastProgressAt = now;
                            lastProgressBytes = entryBytes;
                        }
                        if (totalBytes > 1024L * 1024L * 1024L) {
                            throw new IOException("The DaveFX voice archive is unexpectedly large.");
                        }
                        out.write(buffer, 0, count);
                    }
                }
                recordTtsStage("Finished archive entry " + entryNumber + ": " + name +
                        "; wrote " + entryBytes + " bytes; total extracted: " + totalBytes + " bytes");
            }
        }
        recordTtsStage("Compressed DaveFX archive extraction finished; " + entryNumber +
                " entries and " + totalBytes + " bytes extracted");
    }

    private static File findFile(File root, String suffix) {
        if (!root.isDirectory()) return null;
        File[] children = root.listFiles();
        if (children == null) return null;
        for (File child : children) {
            if (child.isDirectory()) {
                File found = findFile(child, suffix);
                if (found != null) return found;
            } else if (child.getName().toLowerCase().endsWith(suffix)) {
                return child;
            }
        }
        return null;
    }

    private static File findNamedFile(File root, String name) {
        if (!root.isDirectory()) return null;
        File[] children = root.listFiles();
        if (children == null) return null;
        for (File child : children) {
            if (child.isDirectory()) {
                File found = findNamedFile(child, name);
                if (found != null) return found;
            } else if (child.getName().equalsIgnoreCase(name)) {
                return child;
            }
        }
        return null;
    }

    private static File findNamedDirectory(File root, String name) {
        if (!root.isDirectory()) return null;
        File[] children = root.listFiles();
        if (children == null) return null;
        for (File child : children) {
            if (child.isDirectory()) {
                if (child.getName().equalsIgnoreCase(name)) return child;
                File found = findNamedDirectory(child, name);
                if (found != null) return found;
            }
        }
        return null;
    }

    private static void deleteTree(File file) {
        if (!file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) for (File child : children) deleteTree(child);
        file.delete();
    }

    @Override
    protected void handleOnDestroy() {
        requestVersion.incrementAndGet();
        AudioTrack track = activeTrack;
        if (track != null) {
            try { track.stop(); } catch (Exception ignored) {}
            try { track.release(); } catch (Exception ignored) {}
        }
        OfflineTts engine = tts;
        tts = null;
        if (engine != null) engine.release();
        worker.shutdownNow();
        speechGenerator.shutdownNow();
        super.handleOnDestroy();
    }
}
