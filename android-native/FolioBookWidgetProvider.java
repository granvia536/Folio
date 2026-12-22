package com.granvia.folio;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.widget.RemoteViews;

import java.io.File;

public class FolioBookWidgetProvider extends AppWidgetProvider {
    static final String PREFS = "folio_home_widget";
    static final String KEY_BOOK_ID = "book_id";
    static final String KEY_TITLE = "title";
    static final String KEY_AUTHOR = "author";
    static final String KEY_CHAPTER = "chapter";
    static final String KEY_PAGE = "page";
    static final String KEY_COVER = "cover_path";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateOne(context, manager, id);
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, FolioBookWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        for (int id : ids) updateOne(context, manager, id);
    }

    private static void updateOne(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String bookId = prefs.getString(KEY_BOOK_ID, "");
        String title = prefs.getString(KEY_TITLE, "Open Folio");
        String author = prefs.getString(KEY_AUTHOR, "");
        int chapter = prefs.getInt(KEY_CHAPTER, 1);
        int page = prefs.getInt(KEY_PAGE, 1);
        String coverPath = prefs.getString(KEY_COVER, "");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.folio_book_widget);
        String subtitle = author.isEmpty() ? "Continue reading" : author;
        views.setTextViewText(R.id.widget_title, title);
        views.setTextViewText(R.id.widget_subtitle,
                bookId.isEmpty() ? subtitle : "Chapter " + chapter + " · Page " + page);

        if (!coverPath.isEmpty()) {
            Bitmap cover = BitmapFactory.decodeFile(coverPath);
            if (cover != null) views.setImageViewBitmap(R.id.widget_cover, cover);
        }

        Intent launch = new Intent(context, MainActivity.class);
        launch.setAction("com.granvia.folio.OPEN_BOOK");
        launch.putExtra("folio_book_id", bookId);
        launch.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                context, 7400 + widgetId, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pending);
        manager.updateAppWidget(widgetId, views);
    }
}
