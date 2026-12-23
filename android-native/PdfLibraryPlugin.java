package com.granvia.folio;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

@CapacitorPlugin(name = "PdfLibrary")
public class PdfLibraryPlugin extends Plugin {
    private static final String PREFS = "folio_pdf_library";
    private static final String TREE_URI = "tree_uri";

    @PluginMethod
    public void selectFolder(PluginCall call) {
        requestFolder(call);
    }

    @PluginMethod
    public void scan(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        String saved = prefs.getString(TREE_URI, null);
        if (saved == null) {
            requestFolder(call);
            return;
        }
        try {
            Uri savedTree = Uri.parse(saved);
            notifyListeners("voiceFolderReady", new JSObject());
            scanTree(call, savedTree);
        } catch (Exception e) {
            prefs.edit().remove(TREE_URI).apply();
            requestFolder(call);
        }
    }

    private void requestFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, intent, "handleFolderResult");
    }

    @ActivityCallback
    private void handleFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null
                || result.getData().getData() == null) {
            call.reject("Folder access was not granted.");
            return;
        }
        Uri treeUri = result.getData().getData();
        int flags = result.getData().getFlags()
                & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, flags);
            getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE)
                    .edit().putString(TREE_URI, treeUri.toString()).apply();
            // Start Piper preparation immediately after folder permission is saved,
            // before the potentially lengthy recursive PDF scan begins.
            notifyListeners("voiceFolderReady", new JSObject());
            scanTree(call, treeUri);
        } catch (Exception e) {
            call.reject("Could not keep access to that folder: " + e.getMessage());
        }
    }

    private void scanTree(PluginCall call, Uri treeUri) {
        try {
            JSArray files = new JSArray();
            String rootId = DocumentsContract.getTreeDocumentId(treeUri);
            walk(treeUri, rootId, "", files, 0);
            JSObject result = new JSObject();
            result.put("files", files);
            result.put("rootName", rootId);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not scan the selected folder: " + e.getMessage());
        }
    }

    private void walk(Uri treeUri, String parentId, String parentPath, JSArray files, int depth)
            throws Exception {
        if (depth > 20) return;
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId);
        String[] projection = {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED
        };
        try (Cursor cursor = getContext().getContentResolver().query(childrenUri, projection, null, null, null)) {
            if (cursor == null) return;
            int idCol = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameCol = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeCol = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_MIME_TYPE);
            int sizeCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
            int modifiedCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
            while (cursor.moveToNext()) {
                String id = cursor.getString(idCol);
                String name = cursor.getString(nameCol);
                String mime = cursor.getString(mimeCol);
                if (name == null || name.startsWith(".")) continue;
                String path = parentPath.isEmpty() ? name : parentPath + "/" + name;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    walk(treeUri, id, path, files, depth + 1);
                } else if ("application/pdf".equalsIgnoreCase(mime) || name.toLowerCase().endsWith(".pdf")) {
                    Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, id);
                    JSObject item = new JSObject();
                    item.put("uri", fileUri.toString());
                    item.put("name", name);
                    item.put("relativePath", path);
                    item.put("size", sizeCol >= 0 && !cursor.isNull(sizeCol) ? cursor.getLong(sizeCol) : 0);
                    item.put("lastModified", modifiedCol >= 0 && !cursor.isNull(modifiedCol) ? cursor.getLong(modifiedCol) : 0);
                    files.put(item);
                }
            }
        }
    }

    @PluginMethod
    public void readPdf(PluginCall call) {
        String rawUri = call.getString("uri");
        if (rawUri == null || rawUri.isEmpty()) {
            call.reject("A PDF URI is required.");
            return;
        }
        try (InputStream input = getContext().getContentResolver().openInputStream(Uri.parse(rawUri));
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IllegalStateException("The PDF could not be opened.");
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            JSObject result = new JSObject();
            result.put("base64", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP));
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not read PDF: " + e.getMessage());
        }
    }
}
