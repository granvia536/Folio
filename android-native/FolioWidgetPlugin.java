package com.granvia.folio;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(name = "FolioWidget")
public class FolioWidgetPlugin extends Plugin {
    @PluginMethod
    public void updateWidget(PluginCall call) {
        String bookId = call.getString("bookId", "");
        String title = call.getString("title", "Open Folio");
        String author = call.getString("author", "");
        int chapter = call.getInt("chapter", 1);
        int page = call.getInt("page", 1);
        String coverBase64 = call.getString("coverBase64");

        if (bookId.isEmpty()) {
            call.reject("A book ID is required to update the Folio widget.");
            return;
        }

        try {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences(
                    FolioBookWidgetProvider.PREFS, Context.MODE_PRIVATE);
            String previousBookId = prefs.getString(FolioBookWidgetProvider.KEY_BOOK_ID, "");
            android.content.SharedPreferences.Editor editor = prefs.edit()
                    .putString(FolioBookWidgetProvider.KEY_BOOK_ID, bookId)
                    .putString(FolioBookWidgetProvider.KEY_TITLE, title)
                    .putString(FolioBookWidgetProvider.KEY_AUTHOR, author)
                    .putInt(FolioBookWidgetProvider.KEY_CHAPTER, Math.max(1, chapter))
                    .putInt(FolioBookWidgetProvider.KEY_PAGE, Math.max(1, page));
            if (!bookId.equals(previousBookId) && (coverBase64 == null || coverBase64.isEmpty())) {
                editor.remove(FolioBookWidgetProvider.KEY_COVER);
            }

            if (coverBase64 != null && !coverBase64.isEmpty()) {
                byte[] bytes = Base64.decode(coverBase64, Base64.DEFAULT);
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap != null) {
                    File coverFile = new File(getContext().getFilesDir(), "folio-widget-cover.jpg");
                    try (FileOutputStream output = new FileOutputStream(coverFile)) {
                        bitmap.compress(Bitmap.CompressFormat.JPEG, 88, output);
                        output.flush();
                    }
                    bitmap.recycle();
                    editor.putString(FolioBookWidgetProvider.KEY_COVER, coverFile.getAbsolutePath());
                }
            }

            editor.apply();
            FolioBookWidgetProvider.updateAll(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not update the Folio home-screen widget: " + e.getMessage());
        }
    }

    @PluginMethod
    public void consumeWidgetLaunch(PluginCall call) {
        JSObject result = new JSObject();
        Intent intent = getActivity().getIntent();
        String bookId = intent == null ? null : intent.getStringExtra("folio_book_id");
        if (bookId != null && !bookId.isEmpty()) {
            result.put("bookId", bookId);
            intent.removeExtra("folio_book_id");
            getActivity().setIntent(intent);
        }
        call.resolve(result);
    }
}
