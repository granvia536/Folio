#!/usr/bin/env python3
"""Build complete Spanish classic texts for Folio from their identified public editions."""
from __future__ import annotations

import json
import re
import sys
import time
import zipfile
import xml.etree.ElementTree as ET
from io import BytesIO
from pathlib import Path
from urllib.parse import quote

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "classics" / "spanish-classics.json"
HEADERS = {"User-Agent": "FolioReader/1.0 (personal ebook reader; source attribution in app)"}
SESSION = requests.Session()
SESSION.headers.update(HEADERS)


def words(paragraphs):
    return sum(len(re.findall(r"\S+", p)) for p in paragraphs)


def clean_paragraphs(nodes):
    result = []
    for node in nodes:
        for sup in node.select("sup, .reference, .mw-ref"):
            sup.decompose()
        value = " ".join(node.stripped_strings)
        value = re.sub(r"\s+", " ", value).strip()
        if value and not value.startswith(("↑", "Volver", "Obtenido de")):
            result.append(value)
    return result


def fetch_verne():
    chapters = []
    for number in range(1, 38):
        roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
                 "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX",
                 "XX", "XXI", "XXII", "XXIII", "XXIV", "XXV", "XXVI", "XXVII",
                 "XXVIII", "XXIX", "XXX", "XXXI", "XXXII", "XXXIII", "XXXIV",
                 "XXXV", "XXXVI", "XXXVII"][number - 1]
        slug = quote(f"La_vuelta_al_mundo_en_ochenta_días/Capítulo_{roman}", safe="/")
        url = "https://es.wikisource.org/wiki/" + slug
        response = SESSION.get(url, params={"action": "render"}, timeout=40)
        response.raise_for_status()
        soup = BeautifulSoup(response.text, "html.parser")
        content = soup.select_one(".mw-parser-output")
        if content is None:
            raise RuntimeError(f"Wikisource chapter {roman}: main text container not found")
        for unwanted in content.select("table, .noprint, .metadata, .references, .mw-references-wrap, style, script"):
            unwanted.decompose()
        # The old scan sometimes has a short illustration caption before the chapter heading.
        paragraphs = clean_paragraphs(content.select("p"))
        if not paragraphs:
            # Some Wikisource render variants use block divs rather than p tags.
            rendered = content.get_text("\\n", strip=True)
            paragraphs = [re.sub(r"\\s+", " ", line).strip() for line in rendered.splitlines() if line.strip()]
        if not paragraphs:
            preview = content.get_text(" ", strip=True)[:500]
            raise RuntimeError(f"Wikisource chapter {roman}: no readable paragraphs; title={soup.title}; preview={preview}")
        title = f"Capítulo {roman}"
        headings = [h.get_text(" ", strip=True) for h in content.select("h2, h3, h4, h5")]
        for heading in headings:
            normalized = re.sub(r"\s+", " ", heading).strip()
            if normalized and normalized not in {roman, f"Capítulo {roman}"} and len(normalized) > 8:
                title = normalized.title()
                break
        chapters.append({
            "id": f"80-es-ch-{number}",
            "index": number - 1,
            "title": title,
            "paragraphs": paragraphs,
            "wordCount": words(paragraphs),
            "illustrations": []
        })
        time.sleep(0.15)
    total = sum(ch["wordCount"] for ch in chapters)
    if len(chapters) != 37 or total < 35000:
        raise RuntimeError(f"Verne text failed completeness check: {len(chapters)} chapters, {total} words")
    return {
        "title": "La vuelta al mundo en ochenta días",
        "author": "Julio Verne",
        "description": "Texto íntegro en español. Traducción de Vicente Guimerá (edición de 1885). Fuente: Wikisource.",
        "fileName": "la-vuelta-al-mundo-en-ochenta-dias-es.txt",
        "chapters": chapters,
        "totalWords": total
    }


def epub_spine_chapters(data: bytes):
    with zipfile.ZipFile(BytesIO(data)) as archive:
        container = ET.fromstring(archive.read("META-INF/container.xml"))
        rootfile = container.find(".//{*}rootfile")
        if rootfile is None:
            raise RuntimeError("Alice EPUB has no OPF rootfile")
        opf_path = rootfile.get("full-path")
        opf = ET.fromstring(archive.read(opf_path))
        base = str(Path(opf_path).parent)
        manifest = {}
        for item in opf.findall(".//{*}manifest/{*}item"):
            manifest[item.get("id")] = item.get("href")
        chapters = []
        for indexref in opf.findall(".//{*}spine/{*}itemref"):
            href = manifest.get(indexref.get("idref"))
            if not href:
                continue
            path = str(Path(base) / href) if base != "." else href
            try:
                raw = archive.read(path)
            except KeyError:
                raw = archive.read(href)
            page = BeautifulSoup(raw, "html.parser")
            body = page.body or page
            for unwanted in body.select("script, style, nav, .footnotes, .endnotes"):
                unwanted.decompose()
            paragraphs = clean_paragraphs(body.select("p"))
            headings = [h.get_text(" ", strip=True) for h in body.select("h1, h2, h3, h4")]
            if not paragraphs:
                continue
            title = headings[0] if headings else f"Parte {len(chapters) + 1}"
            chapters.append({
                "id": f"alice-es-ch-{len(chapters) + 1}",
                "index": len(chapters),
                "title": title,
                "paragraphs": paragraphs,
                "wordCount": words(paragraphs),
                "illustrations": []
            })
    return chapters


def fetch_alice():
    epub_url = "https://www.textos.info/lewis-carroll/alicia-en-el-pais-de-las-maravillas/epub"
    chapters = []
    try:
        epub_response = SESSION.get(
            epub_url,
            headers={"Referer": "https://www.textos.info/lewis-carroll/alicia-en-el-pais-de-las-maravillas/descargar-epub"},
            timeout=60
        )
        if epub_response.ok and epub_response.content.startswith(b"PK"):
            chapters = epub_spine_chapters(epub_response.content)
    except (requests.RequestException, zipfile.BadZipFile) as error:
        print(f"Direct Alice EPUB download unavailable; trying the full reader page: {error}")
    if not chapters:
        # Fallback to the complete online reader if the host blocks the EPUB endpoint.
        url = "https://www.textos.info/lewis-carroll/alicia-en-el-pais-de-las-maravillas/ebook"
        response = SESSION.get(url, timeout=60)
        response.raise_for_status()
        soup = BeautifulSoup(response.text, "html.parser")
        headings = []
        for heading in soup.find_all(re.compile(r"^h[1-6]$")):
            title = re.sub(r"\\s+", " ", heading.get_text(" ", strip=True)).strip()
            if re.match(r"^\\d{1,2}\\.\\s+", title):
                headings.append((heading, title))
        chapters = []
        for heading, title in headings:
            paragraphs = []
            for node in heading.find_all_next():
                if node.name and re.match(r"^h[1-6]$", node.name):
                    next_title = re.sub(r"\\s+", " ", node.get_text(" ", strip=True)).strip()
                    if re.match(r"^\\d{1,2}\\.\\s+", next_title):
                        break
                if node.name == "p":
                    value = " ".join(node.stripped_strings)
                    value = re.sub(r"\\s+", " ", value).strip()
                    if value:
                        paragraphs.append(value)
            if paragraphs:
                chapters.append({
                    "id": f"alice-es-ch-{len(chapters) + 1}",
                    "index": len(chapters),
                    "title": title,
                    "paragraphs": paragraphs,
                    "wordCount": words(paragraphs),
                    "illustrations": []
                })
        if not chapters:
            title = soup.title.get_text(" ", strip=True) if soup.title else "no page title"
            preview = soup.get_text(" ", strip=True)[:500]
            raise RuntimeError(f"Textos.info returned no chapter text; title={title}; preview={preview}")
    total = sum(ch["wordCount"] for ch in chapters)
    if len(chapters) < 12 or total < 20000:
        raise RuntimeError(f"Alice text failed completeness check: {len(chapters)} chapters, {total} words")
    return {
        "title": "Alicia en el país de las maravillas",
        "author": "Lewis Carroll",
        "description": "Texto íntegro en español. Traducción de Juan Gutiérrez Gili (1927). Fuente: Textos.info.",
        "fileName": "alicia-en-el-pais-de-las-maravillas-es.txt",
        "chapters": chapters,
        "totalWords": total
    }

def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "classic-eighty-days": fetch_verne(),
        "classic-alice-wonderland": fetch_alice(),
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Spanish classics prepared:")
    for key, book in data.items():
        print(f"- {key}: {len(book['chapters'])} chapters, {book['totalWords']} words")
    print(f"Output: {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Spanish classic preparation failed: {exc}", file=sys.stderr)
        raise
