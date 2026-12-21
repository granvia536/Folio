package com.granvia.folio

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.documentfile.provider.DocumentFile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.xmlpull.v1.XmlPullParser
import android.util.Xml
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipInputStream

data class Book(val uri: Uri, val name: String, val type: String)
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState); setContent { FolioApp() } }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FolioApp() {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("folio", 0) }
    val books = remember { mutableStateListOf<Book>() }
    var selected by remember { mutableStateOf<Book?>(null) }
    var page by remember { mutableIntStateOf(0) }
    var pdfBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var pdfPages by remember { mutableIntStateOf(0) }
    var epubHtml by remember { mutableStateOf<String?>(null) }
    var epubBase by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            runCatching { context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            val name = DocumentFile.fromSingleUri(context, uri)?.name ?: "Book"
            val type = if (name.lowercase().endsWith(".pdf")) "PDF" else "EPUB"
            val book = Book(uri, name, type)
            if (books.none { it.uri == uri }) books.add(book)
            prefs.edit().putString("last", uri.toString()).apply()
        }
    }
    fun openBook(book: Book) {
        selected = book; page = 0; pdfBitmap = null; epubHtml = null; epubBase = null
        busy = true
    }
    LaunchedEffect(selected) {
        val book = selected ?: return@LaunchedEffect
        busy = true
        if (book.type == "PDF") {
            val result = withContext(Dispatchers.IO) {
                try {
                    val fd = context.contentResolver.openFileDescriptor(book.uri, "r") ?: return@withContext null
                    val renderer = PdfRenderer(fd)
                    val count = renderer.pageCount
                    val bitmap = if (count > 0) renderer.openPage(0).let { p ->
                        val b = Bitmap.createBitmap((p.width * 1.5f).toInt(), (p.height * 1.5f).toInt(), Bitmap.Config.ARGB_8888)
                        p.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY); p.close(); b
                    } else null
                    Triple(fd, count, bitmap)
                } catch (_: Exception) { null }
            }
            if (result != null) { pdfPages = result.second; pdfBitmap = result.third; result.first.close() }
        } else {
            val html = withContext(Dispatchers.IO) { loadEpub(context, book.uri) }
            epubHtml = html?.first; epubBase = html?.second
        }
        busy = false
    }
    MaterialTheme(colorScheme = lightColorScheme(primary = Color(0xFF665847), background = Color(0xFFF5F1E9), surface = Color(0xFFFFFCF7))) {
        Scaffold(containerColor = Color(0xFFF5F1E9), topBar = {
            TopAppBar(title = { Text(selected?.name ?: "Folio", color = Color(0xFF302A24)) },
                navigationIcon = { if (selected != null) IconButton(onClick = { selected = null }) { Icon(Icons.Default.ArrowBack, "Back") } },
                actions = { if (selected == null) IconButton(onClick = { picker.launch(arrayOf("application/epub+zip", "application/pdf", "application/octet-stream")) }) { Icon(Icons.Default.Add, "Import book") } })
        }) { pad ->
            if (selected == null) {
                Column(Modifier.fillMaxSize().padding(pad).padding(horizontal = 22.dp)) {
                    Text("YOUR LIBRARY", fontSize = 12.sp, color = Color(0xFF887B6B), letterSpacing = 2.sp, modifier = Modifier.padding(top = 20.dp, bottom = 16.dp))
                    if (books.isEmpty()) {
                        Spacer(Modifier.height(80.dp))
                        Text("A quiet place for your books.", fontSize = 23.sp, color = Color(0xFF40372E))
                        Text("Import an EPUB or PDF to begin reading.", color = Color(0xFF82786D), modifier = Modifier.padding(top = 10.dp))
                        Button(onClick = { picker.launch(arrayOf("application/epub+zip", "application/pdf", "application/octet-stream")) }, modifier = Modifier.padding(top = 22.dp), colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF665847))) { Icon(Icons.Default.Add, null); Text("  Add a book") }
                    } else LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(books) { book ->
                            Card(Modifier.fillMaxWidth().clickable { openBook(book) }, colors = CardDefaults.cardColors(containerColor = Color(0xFFEAE3D8)), shape = RoundedCornerShape(5.dp)) {
                                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Box(Modifier.width(48.dp).height(66.dp).background(Color(0xFF8A7964), RoundedCornerShape(3.dp)), contentAlignment = Alignment.Center) { Text(book.type, color = Color.White, fontSize = 11.sp) }
                                    Column(Modifier.weight(1f).padding(start = 16.dp)) { Text(book.name, color = Color(0xFF332C25), fontSize = 16.sp); Text(book.type, color = Color(0xFF887B6B), fontSize = 12.sp, modifier = Modifier.padding(top = 5.dp)) }
                                    IconButton(onClick = { books.remove(book) }) { Icon(Icons.Default.Delete, "Remove from library", tint = Color(0xFF887B6B)) }
                                }
                            }
                        }
                    }
                }
            } else {
                Column(Modifier.fillMaxSize().padding(pad)) {
                    if (busy) Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    else if (selected?.type == "PDF") {
                        pdfBitmap?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxWidth().weight(1f).padding(8.dp)) }
                        Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            IconButton(enabled = page > 0, onClick = { page--; renderPdfPage(context, selected!!.uri, page) { pdfBitmap = it } }) { Icon(Icons.Default.ChevronLeft, "Previous page") }
                            Text("Page ${page + 1} of ${pdfPages}")
                            IconButton(enabled = page + 1 < pdfPages, onClick = { page++; renderPdfPage(context, selected!!.uri, page) { pdfBitmap = it } }) { Icon(Icons.Default.ChevronRight, "Next page") }
                        }
                    } else if (epubHtml != null) {
                        AndroidView(factory = { WebView(it).apply { settings.javaScriptEnabled = false; settings.allowFileAccess = true; webViewClient = WebViewClient(); loadDataWithBaseURL(epubBase, epubHtml!!, "text/html", "UTF-8", null) } }, modifier = Modifier.fillMaxSize())
                    } else Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("This book could not be opened.") }
                }
            }
        }
    }
}

private fun renderPdfPage(context: android.content.Context, uri: Uri, index: Int, done: (Bitmap?) -> Unit) {
    Thread {
        val bitmap = try {
            val fd = context.contentResolver.openFileDescriptor(uri, "r")!!
            val renderer = PdfRenderer(fd)
            val p = renderer.openPage(index)
            val b = Bitmap.createBitmap((p.width * 1.5f).toInt(), (p.height * 1.5f).toInt(), Bitmap.Config.ARGB_8888)
            p.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY); p.close(); renderer.close(); fd.close(); b
        } catch (_: Exception) { null }
        (context as? ComponentActivity)?.runOnUiThread { done(bitmap) }
    }.start()
}

private fun loadEpub(context: android.content.Context, uri: Uri): Pair<String, String>? {
    return try {
        val root = File(context.cacheDir, "epub_current")
        root.deleteRecursively(); root.mkdirs()
        context.contentResolver.openInputStream(uri)?.use { input ->
            ZipInputStream(input).use { zip ->
                var entry = zip.nextEntry
                while (entry != null) {
                    val out = File(root, entry.name)
                    if (!out.canonicalPath.startsWith(root.canonicalPath + File.separator) && out != root) throw SecurityException("Invalid EPUB path")
                    if (entry.isDirectory) out.mkdirs() else { out.parentFile?.mkdirs(); FileOutputStream(out).use { zip.copyTo(it) } }
                    zip.closeEntry(); entry = zip.nextEntry
                }
            }
        }
        val container = File(root, "META-INF/container.xml")
        val parser = Xml.newPullParser()
        container.inputStream().use { parser.setInput(it, "UTF-8") }
        var opfPath: String? = null
        while (parser.eventType != XmlPullParser.END_DOCUMENT) {
            if (parser.eventType == XmlPullParser.START_TAG && parser.name == "rootfile") opfPath = parser.getAttributeValue(null, "full-path")
            parser.next()
        }
        val opf = File(root, opfPath ?: return null)
        val base = opf.parentFile ?: root
        val op = Xml.newPullParser(); opf.inputStream().use { op.setInput(it, "UTF-8") }
        val manifest = mutableMapOf<String, String>(); val spine = mutableListOf<String>()
        var inSpine = false
        while (op.eventType != XmlPullParser.END_DOCUMENT) {
            if (op.eventType == XmlPullParser.START_TAG) when (op.name) {
                "item" -> { val id = op.getAttributeValue(null, "id"); val href = op.getAttributeValue(null, "href"); if (id != null && href != null) manifest[id] = href }
                "spine" -> inSpine = true
                "itemref" -> if (inSpine) op.getAttributeValue(null, "idref")?.let { spine.add(it) }
            }
            if (op.eventType == XmlPullParser.END_TAG && op.name == "spine") inSpine = false
            op.next()
        }
        val chapter = spine.firstNotNullOfOrNull { id -> manifest[id]?.let { File(base, it) }?.takeIf { it.exists() } } ?: return null
        val html = chapter.readText(Charsets.UTF_8)
        val css = "<meta name='viewport' content='width=device-width, initial-scale=1'><style>body{font-family:serif;font-size:19px;line-height:1.7;color:#302a24;background:#fffdf8;padding:22px;max-width:760px;margin:auto}img{max-width:100%;height:auto}</style>"
        val finalHtml = if (html.contains("<head", true)) html.replace(Regex("(?i)<head[^>]*>"), "$0$css") else "<html><head>$css</head><body>$html</body></html>"
        Pair(finalHtml, chapter.parentFile?.toURI()?.toString() ?: base.toURI().toString())
    } catch (_: Exception) { null }
}
