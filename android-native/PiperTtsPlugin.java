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
    private volatile long speechStartedAt;
    private volatile long preparationStartedAt;

    @PluginMethod
    public void prepare(PluginCall call) {
        preparationStartedAt = android.os.SystemClock.elapsedRealtime();
        publishSpeechProgress("Starting automatic DaveFX voice preparation", false);
        worker.execute(() -> {
            try {
                publishTtsStage("Preparing DaveFX voice engine in the background");
                ensureEngine();
                publishSpeechProgress("DaveFX voice ready", false);
                JSObject result = new JSObject();
                result.put("ready", true);
                call.resolve(result);
            } catch (OutOfMemoryError error) {
                publishSpeechProgress("Voice preparation failed: Android ran out of memory", false);
                call.reject("Folio could not prepare the DaveFX voice engine because Android ran out of memory.");
            } catch (Exception error) {
                publishSpeechProgress("Voice preparation failed: " +
                        (error.getMessage() == null ? "unknown error" : error.getMessage()), false);
                call.reject(error.getMessage() == null ? "Could not prepare the DaveFX voice engine." : error.getMessage());
            }
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.trim().isEmpty()) {
            call.reject("There is no text to read.");
            return;
        }
        final int request = requestVersion.incrementAndGet();
        final float speechSpeed = Math.max(0.7f, Math.min(1.3f, call.getFloat("speed", 0.7f)));
        activeCall = call;
        speechStartedAt = android.os.SystemClock.elapsedRealtime();
        publishSpeechProgress("Starting speech request", false);
        worker.execute(() -> {
            AudioTrack track = null;
            try {
                publishTtsStage("Piper checking cached voice files");
                OfflineTts engine = ensureEngine();
                if (request != requestVersion.get()) return;

                // Keep every sentence intact. Generate the next complete sentence
                // while Android plays the current one, avoiding artificial pauses
                // in the middle of a sentence without building one huge paragraph waveform.
                java.util.List<String> chunks = splitSpeechText(text);
                if (chunks.isEmpty()) throw new IOException("There is no readable text in this paragraph.");
                publishTtsStage("Piper prepared " + chunks.size() + " complete sentence chunks; paragraph characters: " + text.length());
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
                    call.resolve(result);
                } else {
                }
            } catch (OutOfMemoryError error) {
                if (request == requestVersion.get()) {
                    publishSpeechProgress("Speech could not start: phone memory is insufficient", false);
                    Log.e("FolioPiper", "Out of memory during offline Piper narration", error);
                    call.reject("Folio ran out of memory while preparing speech. Try again with a shorter paragraph.");
                }
            } catch (Exception error) {
                if (request == requestVersion.get()) {
                    publishSpeechProgress("Speech could not start: " + (error.getMessage() == null ? "unknown error" : error.getMessage()), false);
                    Log.e("FolioPiper", "Offline Piper narration failed", error);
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
            JSObject result = new JSObject();
            result.put("stopped", true);
            pending.resolve(result);
        }
        call.resolve();
    }

    private synchronized OfflineTts ensureEngine() throws Exception {
        if (tts != null) return tts;

        publishTtsStage("Checking whether the DaveFX voice is already extracted");
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        String savedTree = prefs.getString(TREE_URI, null);
        if (savedTree == null || savedTree.isEmpty()) {
            throw new IOException("Select your PDF folder first. Folio will look for the DaveFX voice in that same folder.");
        }

        publishTtsStage("Checking app-private voice folder");
        File modelRoot = new File(getContext().getFilesDir(), "folio-piper-davefx");
        File model = findFile(modelRoot, ".onnx");
        File tokens = findNamedFile(modelRoot, "tokens.txt");
        File phonemeData = findNamedDirectory(modelRoot, "espeak-ng-data");

        publishTtsStage("Checking cached ONNX model, tokens, eSpeak data and extraction-complete marker");
        if (!isVoiceCacheComplete(modelRoot, model, tokens, phonemeData)) {
            publishTtsStage("Voice cache is missing or incomplete; deleting partial files before extracting again");
            deleteTree(modelRoot);
            if (!modelRoot.mkdirs() && !modelRoot.isDirectory()) {
                throw new IOException("Folio could not create its private Piper voice folder.");
            }
            publishTtsStage("Searching selected PDF folder and subfolders for " + VOICE_ARCHIVE);
            Uri archive = findVoiceArchive(Uri.parse(savedTree), DocumentsContract.getTreeDocumentId(Uri.parse(savedTree)), 0);
            if (archive == null) {
                throw new IOException("Folio could not find " + VOICE_ARCHIVE + " in your selected PDF folder.");
            }
            publishTtsStage("Voice archive found; opening archive from selected folder");
            try (InputStream input = getContext().getContentResolver().openInputStream(archive)) {
                if (input == null) throw new IOException("Folio could not open the DaveFX voice archive.");
                publishTtsStage("Extracting compressed DaveFX voice archive into app storage");
                extractTarBz2(input, modelRoot);
            }
            publishTtsStage("Archive extraction finished; checking model and support-file integrity");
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
            publishTtsStage("Voice extraction verified and marked complete; model bytes: " + model.length() +
                    "; tokens bytes: " + tokens.length() + "; eSpeak data bytes: " + directorySize(phonemeData));
        }

        publishTtsStage("Validating complete voice cache before native engine creation");
        if (!isVoiceCacheComplete(modelRoot, model, tokens, phonemeData)) {
            throw new IOException("The DaveFX voice cache failed its integrity check. Folio will not pass incomplete files to Piper.");
        }

        publishTtsStage("Preparing Piper VITS model configuration");
        OfflineTtsVitsModelConfig vits = new OfflineTtsVitsModelConfig();
        vits.setModel(model.getAbsolutePath());
        vits.setTokens(tokens.getAbsolutePath());
        vits.setDataDir(phonemeData.getAbsolutePath());

        OfflineTtsModelConfig modelConfig = new OfflineTtsModelConfig();
        modelConfig.setVits(vits);
        modelConfig.setNumThreads(2);
        modelConfig.setDebug(false);

        OfflineTtsConfig config = new OfflineTtsConfig();
        config.setModel(modelConfig);
        config.setMaxNumSentences(1);
        // The voice is extracted to app-private files, not packaged Android assets.
        publishTtsStage("Creating native Piper ONNX engine; this may use substantial memory");
        tts = new OfflineTts(null, config);
        publishTtsStage("Native Piper ONNX engine initialised successfully");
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

    private void publishTtsStage(String stage) {
        publishSpeechProgress(stage, false);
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
                publishTtsStage("Reading next entry from the compressed DaveFX archive; extracted so far: " +
                        totalBytes + " bytes across " + entryNumber + " entries");
                TarArchiveEntry entry = tar.getNextTarEntry();
                if (entry == null) break;
                entryNumber++;
                String name = entry.getName();
                publishTtsStage("Inspecting archive entry " + entryNumber + ": " +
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
                publishTtsStage("Writing archive entry " + entryNumber + ": " + name +
                        "; expected size: " + entry.getSize() + " bytes");
                long entryBytes = 0;
                try (FileOutputStream out = new FileOutputStream(output)) {
                    int count;
                    while ((count = tar.read(buffer)) != -1) {
                        totalBytes += count;
                        entryBytes += count;
                        if (totalBytes > 1024L * 1024L * 1024L) {
                            throw new IOException("The DaveFX voice archive is unexpectedly large.");
                        }
                        out.write(buffer, 0, count);
                    }
                }
                publishTtsStage("Finished archive entry " + entryNumber + ": " + name +
                        "; wrote " + entryBytes + " bytes; total extracted: " + totalBytes + " bytes");
            }
        }
        publishTtsStage("Compressed DaveFX archive extraction finished; " + entryNumber +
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
