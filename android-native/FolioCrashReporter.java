package com.granvia.folio;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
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
    private static final String FILE_NAME = "Folio-debug-report.txt";
    private static volatile Thread.UncaughtExceptionHandler previousHandler;

    private FolioCrashReporter() {}

    public static void install(Context context) {
        final Context app = context.getApplicationContext();
        if (previousHandler != null) return;
        android.content.SharedPreferences prefs = app.getSharedPreferences("folio_crash_reporter", Context.MODE_PRIVATE);
        boolean previousSessionWasOpen = prefs.getBoolean("session_open", false);
        String previousStage = prefs.getString("last_stage", "Unknown");
        if (previousSessionWasOpen) {
            try {
                writeReport(app, "PREVIOUS SESSION TERMINATED UNEXPECTEDLY", null,
                        "Folio detected that the previous app process did not close normally.\\n" +
                        "Last recorded stage: " + previousStage + "\\n" +
                        "This can indicate a native crash or the operating system terminating the process.\\n");
            } catch (Throwable reportError) {
                Log.e(TAG, "Could not save unexpected-exit report", reportError);
            }
        }
        prefs.edit().putBoolean("session_open", true).putString("last_stage", "MainActivity starting").apply();

        previousHandler = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                writeReport(app, "FATAL APP CRASH", error,
                        "Thread: " + thread.getName() + "\\n" +
                        "Last recorded stage: " + prefs.getString("last_stage", "Unknown") + "\\n");
            } catch (Throwable reportError) {
                Log.e(TAG, "Could not save crash report", reportError);
            } finally {
                prefs.edit().putBoolean("session_open", false).apply();
                Thread.UncaughtExceptionHandler previous = previousHandler;
                if (previous != null) previous.uncaughtException(thread, error);
            }
        });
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
        StringBuilder report = new StringBuilder();
        report.append("FOLIO ANDROID DEBUG REPORT\n");
        report.append("Created: ").append(new SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.US).format(new Date())).append("\n");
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
            saveToDownloads(context, report.toString());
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

    private static void saveToDownloads(Context context, String report) {
        Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        try (Cursor cursor = context.getContentResolver().query(
                collection,
                new String[]{MediaStore.Downloads._ID},
                MediaStore.Downloads.DISPLAY_NAME + "=?",
                new String[]{FILE_NAME},
                null)) {
            if (cursor != null) {
                while (cursor.moveToNext()) {
                    long id = cursor.getLong(0);
                    Uri old = Uri.withAppendedPath(collection, Long.toString(id));
                    context.getContentResolver().delete(old, null, null);
                }
            }
        } catch (Exception error) {
            Log.w(TAG, "Could not replace the previous debug report", error);
        }

        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, FILE_NAME);
        values.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri destination = context.getContentResolver().insert(collection, values);
        if (destination == null) throw new IllegalStateException("Android did not create the Downloads report file.");
        try (OutputStream output = context.getContentResolver().openOutputStream(destination, "w")) {
            if (output == null) throw new IllegalStateException("Android could not open the Downloads report file.");
            output.write(report.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            output.flush();
        } catch (Exception error) {
            context.getContentResolver().delete(destination, null, null);
            throw new IllegalStateException("Could not write Folio-debug-report.txt to Downloads.", error);
        }
        ContentValues ready = new ContentValues();
        ready.put(MediaStore.Downloads.IS_PENDING, 0);
        context.getContentResolver().update(destination, ready, null, null);
        Log.i(TAG, "Saved debug report to Downloads/" + FILE_NAME);
    }
}
