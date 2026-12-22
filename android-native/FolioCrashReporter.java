package com.granvia.folio;

import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public final class FolioCrashReporter {
    private static final String TAG = "FolioCrashReporter";
    private static final String REPORT_FOLDER = Environment.DIRECTORY_DOWNLOADS + "/Folio Debug Reports/";
    private static volatile Thread.UncaughtExceptionHandler previousHandler;

    private FolioCrashReporter() {}

    public static void install(Context context) {
        final Context app = context.getApplicationContext();
        if (previousHandler != null) return;
        android.content.SharedPreferences prefs = app.getSharedPreferences("folio_crash_reporter", Context.MODE_PRIVATE);
        boolean previousSessionWasOpen = prefs.getBoolean("session_open", false);
        String previousStage = prefs.getString("last_stage", "Unknown");
        boolean ttsWasInterrupted = prefs.getBoolean("tts_attempt_active", false);
        if (ttsWasInterrupted) {
            String ttsStage = prefs.getString("tts_attempt_stage", "Unknown");
            int request = prefs.getInt("tts_attempt_request", -1);
            try {
                writeReport(app, "PIPER TTS PROCESS TERMINATED DURING VOICE START", null,
                        "Folio began a Piper TTS attempt but the attempt did not finish normally.\n" +
                        "Last recorded TTS stage: " + ttsStage + "\n" +
                        "Piper request number: " + request + "\n" +
                        "This can indicate a native Piper crash or Android terminating the process.\n");
            } catch (Throwable reportError) {
                Log.e(TAG, "Could not save interrupted Piper report", reportError);
            }
            prefs.edit().putBoolean("tts_attempt_active", false).commit();
        } else if (previousSessionWasOpen) {
            try {
                writeReport(app, "PREVIOUS SESSION TERMINATED UNEXPECTEDLY", null,
                        "Folio detected that the previous app process did not close normally.\n" +
                        "Last recorded stage: " + previousStage + "\n" +
                        "This can indicate a native crash or the operating system terminating the process.\n");
            } catch (Throwable reportError) {
                Log.e(TAG, "Could not save unexpected-exit report", reportError);
            }
        }
        prefs.edit().putBoolean("session_open", true).putString("last_stage", "MainActivity starting").apply();

        previousHandler = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                writeReport(app, "FATAL APP CRASH", error,
                        "Thread: " + thread.getName() + "\n" +
                        "Last recorded stage: " + prefs.getString("last_stage", "Unknown") + "\n");
            } catch (Throwable reportError) {
                Log.e(TAG, "Could not save crash report", reportError);
            } finally {
                prefs.edit().putBoolean("session_open", false).apply();
                Thread.UncaughtExceptionHandler previous = previousHandler;
                if (previous != null) previous.uncaughtException(thread, error);
            }
        });
    }

    public static void beginTtsAttempt(Context context, int request, String voiceArchive) {
        Context app = context.getApplicationContext();
        android.content.SharedPreferences prefs = app.getSharedPreferences("folio_crash_reporter", Context.MODE_PRIVATE);
        String stage = "Piper TTS start requested; preparing voice engine";
        boolean saved = prefs.edit()
                .putBoolean("tts_attempt_active", true)
                .putInt("tts_attempt_request", request)
                .putString("tts_attempt_stage", stage)
                .commit();
        if (!saved) Log.e(TAG, "Could not persist Piper TTS attempt marker");
        try {
            writeReport(app, "PIPER TTS ATTEMPT STARTED", null,
                    "A new debug report was created when the user tried to start voice reading.\n" +
                    "Piper request number: " + request + "\n" +
                    "Voice archive expected: " + voiceArchive + "\n" +
                    "Current stage: " + stage + "\n" +
                    "If Folio or Piper is terminated, this report will be updated on the next app launch.\n");
        } catch (Throwable error) {
            Log.e(TAG, "Could not save initial Piper attempt report", error);
        }
    }

    public static void setTtsStage(Context context, String stage) {
        Context app = context.getApplicationContext();
        android.content.SharedPreferences prefs = app.getSharedPreferences("folio_crash_reporter", Context.MODE_PRIVATE);
        String safeStage = stage == null ? "Unknown" : stage;
        // Persist each checkpoint without repeatedly rewriting a report during archive extraction.
        // If the process dies, install() writes the last committed checkpoint on the next launch.
        boolean saved = prefs.edit().putString("tts_attempt_stage", safeStage).commit();
        if (!saved) Log.e(TAG, "Could not persist Piper TTS stage");
        try {
            writeLiveTtsStatus(app, safeStage);
        } catch (Throwable reportError) {
            Log.e(TAG, "Could not update live Piper status report", reportError);
        }
    }

    public static void finishTtsAttempt(Context context, String result, Throwable error) {
        Context app = context.getApplicationContext();
        android.content.SharedPreferences prefs = app.getSharedPreferences("folio_crash_reporter", Context.MODE_PRIVATE);
        int request = prefs.getInt("tts_attempt_request", -1);
        String stage = prefs.getString("tts_attempt_stage", "Unknown");
        String title = error == null ? "PIPER TTS ATTEMPT FINISHED" : "PIPER TTS FAILURE";
        String details = "Piper request number: " + request + "\n" +
                "Last recorded TTS stage: " + stage + "\n" +
                (result == null ? "" : result + "\n");
        try {
            writeReport(app, title, error, details);
        } catch (Throwable reportError) {
            Log.e(TAG, "Could not save final Piper report", reportError);
        } finally {
            try {
                writeLiveTtsStatus(app, "Finished: " + (result == null ? title : result));
            } catch (Throwable reportError) {
                Log.e(TAG, "Could not finish live Piper status report", reportError);
            }
            prefs.edit().putBoolean("tts_attempt_active", false).commit();
        }
    }

    private static void writeLiveTtsStatus(Context context, String stage) {
        final String fileName = "Folio-Piper-Live-Status.txt";
        final String relativePath = REPORT_FOLDER;
        String created = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.US).format(new Date());
        android.content.SharedPreferences prefs = context.getSharedPreferences(
                "folio_crash_reporter", Context.MODE_PRIVATE);
        int request = prefs.getInt("tts_attempt_request", -1);
        String report = "FOLIO PIPER LIVE STATUS\\n" +
                "Updated: " + created + "\\n" +
                "Device: " + Build.MANUFACTURER + " " + Build.MODEL + "\\n" +
                "Android: " + Build.VERSION.RELEASE + " (SDK " + Build.VERSION.SDK_INT + ")\\n" +
                "App ID: " + context.getPackageName() + "\\n" +
                "App version: " + getVersion(context) + "\\n" +
                "Piper request: " + request + "\\n" +
                "Current stage: " + stage + "\\n";

        Uri existing = null;
        String selection = MediaStore.Downloads.DISPLAY_NAME + "=? AND " +
                MediaStore.Downloads.RELATIVE_PATH + "=?";
        String[] selectionArgs = {fileName, relativePath};
        try (android.database.Cursor cursor = context.getContentResolver().query(
                MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                new String[]{MediaStore.Downloads._ID},
                selection, selectionArgs, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                long id = cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.Downloads._ID));
                existing = Uri.withAppendedPath(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI, Long.toString(id));
            }
        } catch (Exception queryError) {
            Log.w(TAG, "Could not find existing live Piper status report", queryError);
        }

        if (existing == null) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
            values.put(MediaStore.Downloads.RELATIVE_PATH, relativePath);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            existing = context.getContentResolver().insert(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (existing == null) {
                throw new IllegalStateException("Android did not create the live Piper status report.");
            }
        }

        try (OutputStream output = context.getContentResolver().openOutputStream(existing, "wt")) {
            if (output == null) throw new IllegalStateException("Android could not open the live Piper status report.");
            output.write(report.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            output.flush();
        } catch (Exception error) {
            throw new IllegalStateException("Could not update Downloads/Folio Debug Reports/" + fileName, error);
        }

        ContentValues ready = new ContentValues();
        ready.put(MediaStore.Downloads.IS_PENDING, 0);
        context.getContentResolver().update(existing, ready, null, null);
    }

    public static void setStage(Context context, String stage) {
        context.getApplicationContext()
                .getSharedPreferences("folio_crash_reporter", Context.MODE_PRIVATE)
                .edit().putString("last_stage", stage == null ? "Unknown" : stage).apply();
    }

    public static void markCleanShutdown(Context context) {
        context.getApplicationContext()
                .getSharedPreferences("folio_crash_reporter", Context.MODE_PRIVATE)
                .edit().putBoolean("session_open", false).apply();
    }

    public static void writeReport(Context context, String title, Throwable error, String extra) {
        String created = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.US).format(new Date());
        StringBuilder report = new StringBuilder();
        report.append("FOLIO ANDROID DEBUG REPORT\n");
        report.append("Created: ").append(created).append("\n");
        report.append("Type: ").append(title == null ? "DIAGNOSTIC" : title).append("\n");
        report.append("Device: ").append(Build.MANUFACTURER).append(" ").append(Build.MODEL).append("\n");
        report.append("Android: ").append(Build.VERSION.RELEASE).append(" (SDK ").append(Build.VERSION.SDK_INT).append(")\n");
        report.append("App ID: ").append(context.getPackageName()).append("\n");
        report.append("App version: ").append(getVersion(context)).append("\n");
        report.append("\nDETAILS\n");
        if (extra != null) report.append(extra).append("\n");
        if (error != null) {
            StringWriter stack = new StringWriter();
            error.printStackTrace(new PrintWriter(stack));
            report.append("\nEXCEPTION AND STACK TRACE\n").append(stack);
        } else {
            report.append("No Java exception was supplied. This is a diagnostic failure report.\n");
        }
        report.append("\nEND OF REPORT\n");

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            String timestamp = new SimpleDateFormat("yyyyMMdd-HHmmss-SSS", Locale.US).format(new Date());
            String safeTitle = (title == null ? "DIAGNOSTIC" : title)
                    .toLowerCase(Locale.US)
                    .replaceAll("[^a-z0-9]+", "-")
                    .replaceAll("^-|-$", "");
            String fileName = "Folio-" + safeTitle + "-" + timestamp + ".txt";
            saveToDebugFolder(context, fileName, report.toString());
        } else {
            Log.e(TAG, "Android version does not support the Downloads MediaStore API. Report follows:\n" + report);
        }
    }

    private static String getVersion(Context context) {
        try {
            return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName;
        } catch (Exception ignored) {
            return "unknown";
        }
    }

    private static void saveToDebugFolder(Context context, String fileName, String report) {
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
        values.put(MediaStore.Downloads.RELATIVE_PATH, REPORT_FOLDER);
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri destination = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (destination == null) throw new IllegalStateException("Android did not create the Folio debug report file.");
        try (OutputStream output = context.getContentResolver().openOutputStream(destination, "w")) {
            if (output == null) throw new IllegalStateException("Android could not open the Folio debug report file.");
            output.write(report.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            output.flush();
        } catch (Exception error) {
            context.getContentResolver().delete(destination, null, null);
            throw new IllegalStateException("Could not write Folio debug report to Downloads/Folio Debug Reports/.", error);
        }
        ContentValues ready = new ContentValues();
        ready.put(MediaStore.Downloads.IS_PENDING, 0);
        context.getContentResolver().update(destination, ready, null, null);
        Log.i(TAG, "Saved debug report to " + REPORT_FOLDER + fileName);
    }
}
