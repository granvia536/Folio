# Folio

A standalone Android ebook reader for EPUB and PDF.

## Build
Pushes to `main` run GitHub Actions and upload `Folio-debug-apk`. The APK is available from the successful workflow run's Artifacts section.

## First release
- Import local EPUB and PDF files through Android's document picker.
- Read PDF files with Android's native PDF renderer.
- Read the first spine chapter of EPUB files with local resources.
- Offline-first: book files remain on the device; no account or network service is used.

Package: `com.granvia.folio`

Build workflow: `.github/workflows/android.yml`.
