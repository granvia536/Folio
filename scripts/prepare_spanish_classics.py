#!/usr/bin/env python3
"""Prepare full Spanish classic texts for Folio's offline APK build."""
from __future__ import annotations

import html
import json
import re
import subprocess
import tempfile
import time
import unicodedata
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "classics" / "spanish-classics.json"
ALICE_PDF = "https://www.bancar.org.ar/wp-content/uploads/2022/06/Carroll-Alicia-en-el-pais-de-las-maravillas.pdf"
WIKISOURCE_API = "https://es.wikisource.org/w/api.php"
ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII",
          "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI", "XXII",
          "XXIII", "XXIV", "XXV", "XXVI", "XXVII", "XXVIII", "XXIX", "XXX", "XXXI",
          "XXXII", "XXXIII", "XXXIV", "XXXV", "XXXVI", "XXXVII"]

def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (compatible; FolioReader/1.0; +https://github.com/granvia536/Folio)",
        "Accept": "application/json,text/html,application/pdf,*/*",
    })
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 4:
                raise
            time.sleep(3 * (attempt + 1))
    raise RuntimeError("The source server did not respond after retries.")

def words(paragraphs: list[str]) -> int:
    return sum(len(re.findall(r"\S+", p)) for p in paragraphs)

class ParagraphParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.skip = 0
        self.parts: list[str] = []
        self.current: list[str] = []
        self.paragraphs: list[str] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag in ("sup", "style", "script"):
            self.skip += 1
        if tag == "p":
            self.depth += 1
            if self.depth == 1:
                self.current = []
        elif tag in ("br",) and self.depth and not self.skip:
            self.current.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag in ("sup", "style", "script") and self.skip:
            self.skip -= 1
        if tag == "p" and self.depth:
            self.depth -= 1
            if self.depth == 0:
                value = re.sub(r"\s+", " ", "".join(self.current)).strip()
                if len(value) > 25:
                    self.paragraphs.append(value)
                self.current = []

    def handle_data(self, data: str) -> None:
        if self.depth and not self.skip:
            self.current.append(data)

def build_around_world() -> dict:
    titles = [f"La vuelta al mundo en ochenta días/Capítulo {roman}" for roman in ROMANS]
    params = urllib.parse.urlencode({
        "action": "query",
        "prop": "revisions",
        "rvprop": "content",
        "rvslots": "main",
        "titles": "|".join(titles),
        "format": "json",
        "formatversion": "2"
    })
    payload = json.loads(fetch(f"{WIKISOURCE_API}?{params}").decode("utf-8"))
    if "error" in payload:
        raise RuntimeError(f"Wikisource export failed: {payload['error']}")
    pages = {}
    for page in payload.get("query", {}).get("pages", []):
        if page.get("missing"):
            continue
        revisions = page.get("revisions", [])
        slots = revisions[0].get("slots", {}) if revisions else {}
        main_slot = slots.get("main", {})
        pages[page.get("title", "")] = main_slot.get("content", main_slot.get("*", ""))

    chapters = []
    for chapter_index, roman in enumerate(ROMANS):
        title = f"La vuelta al mundo en ochenta días/Capítulo {roman}"
        raw = pages.get(title)
        if not raw:
            # MediaWiki may return canonical title capitalization/spacing.
            raw = next((value for key, value in pages.items()
                        if key.casefold().endswith(f"/capítulo {roman}".casefold())), "")
        if not raw:
            raise RuntimeError(f"Wikisource did not return chapter {roman}; API returned page titles: {list(pages.keys())[:40]}")
        if roman == "I":
            print("DEBUG CHAPTER I WIKITEXT:", raw[:3000])
        # Strip the limited wiki markup used by the transcribed chapter pages.
        raw = re.sub(r"<!--.*?-->", "", raw, flags=re.DOTALL)
        raw = re.sub(r"<ref[^>]*>.*?</ref>", "", raw, flags=re.DOTALL | re.IGNORECASE)
        raw = re.sub(r"<ref[^>]*/>", "", raw, flags=re.IGNORECASE)
        raw = re.sub(r"<br\s*/?>", "\\n", raw, flags=re.IGNORECASE)
        for _ in range(8):
            cleaned = re.sub(r"\{\{[^{}]*\}\}", "", raw, flags=re.DOTALL)
            if cleaned == raw:
                break
            raw = cleaned
        raw = re.sub(r"\[\[([^\]|]+)\|([^\]]+)\]\]", r"\2", raw)
        raw = re.sub(r"\[\[([^\]]+)\]\]", r"\1", raw)
        raw = re.sub(r"\[\[File:[^\]]+\]\]", "", raw, flags=re.IGNORECASE)
        raw = re.sub(r"'{2,5}", "", raw)
        raw = re.sub(r"^\s*=+.*?=+\s*$", "", raw, flags=re.MULTILINE)
        raw = html.unescape(raw)
        lines = [line.strip() for line in raw.replace("\r", "").split("\n")]
        lines = [line for line in lines if line and not re.fullmatch(r"\d{1,3}", line)]
        # The first lines contain the work/chapter heading and the printed
        # chapter title. Keep the actual story paragraphs after those labels.
        while lines and (
            ascii_upper(lines[0]).startswith("LA VUELTA AL MUNDO")
            or ascii_upper(lines[0]).startswith("CAPITULO ")
            or ascii_upper(lines[0]) == roman
        ):
            lines.pop(0)
        paragraphs = paragraphs_from_lines(lines)
        count = words(paragraphs)
        if count < 100:
            raise RuntimeError(f"Wikisource chapter {roman} appears incomplete ({count} words)")
        chapters.append({
            "id": f"80-es-ch-{chapter_index + 1}",
            "index": chapter_index,
            "title": f"Capítulo {roman}",
            "paragraphs": paragraphs,
            "wordCount": count,
            "illustrations": []
        })

    total = sum(ch["wordCount"] for ch in chapters)
    if len(chapters) != 37 or total < 35000:
        raise RuntimeError(f"La vuelta al mundo failed completeness checks: {len(chapters)} chapters, {total} words")
    return {
        "title": "La vuelta al mundo en ochenta días",
        "author": "Julio Verne",
        "translator": "Vicente Guimerá (1885)",
        "source": "Wikisource, complete Spanish 1885 edition",
        "sourceUrl": "https://es.wikisource.org/wiki/La_vuelta_al_mundo_en_ochenta_d%C3%ADas",
        "license": "CC BY-SA 4.0",
        "chapters": chapters,
        "totalWords": total
    }

def ascii_upper(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", value.upper())
                   if unicodedata.category(c) != "Mn")

def clean_alice_lines(raw: str) -> list[str]:
    output = []
    for line in raw.replace("\r", "").split("\n"):
        line = line.replace("\f", "").strip()
        if not line:
            output.append("")
            continue
        normalized = ascii_upper(line)
        if normalized == "ALICIA" or re.fullmatch(r"\d{1,3}", line):
            continue
        if re.match(r"^\d+\s*[\.\-]\s*ALICIA\b", normalized):
            continue
        if normalized.startswith("BIBLIOTECA NACIONAL") or normalized.startswith("DOS OBRAS MARAVILLOSAS"):
            break
        output.append(line)
    return output

def paragraphs_from_lines(lines: list[str]) -> list[str]:
    paragraphs = []
    buffer: list[str] = []
    for line in lines:
        if not line.strip():
            if buffer:
                paragraphs.append(" ".join(buffer).strip())
                buffer = []
            continue
        text = re.sub(r"\s+", " ", line).strip()
        if buffer and buffer[-1].endswith("-"):
            buffer[-1] = buffer[-1][:-1] + text
        else:
            buffer.append(text)
    if buffer:
        paragraphs.append(" ".join(buffer).strip())
    return [p for p in paragraphs if len(p) > 25]

def build_alice() -> dict:
    with tempfile.TemporaryDirectory() as temp:
        pdf_path = Path(temp) / "alice-1927.pdf"
        pdf_path.write_bytes(fetch(ALICE_PDF))
        extracted = subprocess.run(
            ["pdftotext", "-layout", str(pdf_path), "-"],
            check=True, capture_output=True, text=True, encoding="utf-8", errors="replace"
        ).stdout

    lines = clean_alice_lines(extracted)
    heading_re = re.compile(
        r"^\s*CAP[IÍ]TULO\s+(PRIMERO|SEGUNDO|TERCERO|CUARTO|QUINTO|SEXTO|S[EÉ]PTIMO|OCTAVO|NOVENO|D[EÉ]CIMO|UND[EÉ]CIMO|DUOD[EÉ]CIMO|I{1,3}|IV|VI{0,3}|IX|X{1,2})\s*$",
        re.IGNORECASE
    )
    matches = []
    for index, line in enumerate(lines):
        normalized = ascii_upper(line)
        match = heading_re.match(normalized)
        if match:
            matches.append((index, match.group(1).upper()))
    expected = ["PRIMERO", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]
    if len(matches) != 12:
        raise RuntimeError(f"Alicia PDF must contain 12 chapter headings; found {len(matches)}")

    chapters = []
    preface = paragraphs_from_lines(lines[:matches[0][0]])
    if words(preface) >= 50:
        chapters.append({
            "id": "alice-es-preface", "index": 0, "title": "Prefacio",
            "paragraphs": preface, "wordCount": words(preface), "illustrations": []
        })

    title_names = [
        "En la madriguera", "La balsa de lágrimas", "Una carrera electoral y una larga historia",
        "El Conejo envía a un conejillo de Indias", "Consejos de una oruga",
        "Cerdo y pimienta", "Una merienda de locos", "El campo de croquet de la Reina",
        "La historia de la Falsa Tortuga", "La cuadrilla de la langosta",
        "¿Quién robó las tartas?", "La declaración de Alicia"
    ]
    for chapter_number, (line_index, _) in enumerate(matches):
        end = matches[chapter_number + 1][0] if chapter_number + 1 < len(matches) else len(lines)
        segment = lines[line_index + 1:end]
        # The first non-empty line after the chapter marker is its printed title.
        while segment and not segment[0].strip():
            segment.pop(0)
        if segment:
            segment = segment[1:]
        paragraphs = paragraphs_from_lines(segment)
        count = words(paragraphs)
        if count < 500:
            raise RuntimeError(f"Alicia chapter {chapter_number + 1} appears incomplete ({count} words)")
        chapters.append({
            "id": f"alice-es-ch-{chapter_number + 1}",
            "index": len(chapters),
            "title": title_names[chapter_number],
            "paragraphs": paragraphs,
            "wordCount": count,
            "illustrations": []
        })

    total = sum(ch["wordCount"] for ch in chapters)
    if len(matches) != 12 or total < 15000:
        raise RuntimeError(f"Alicia failed completeness checks: {len(matches)} chapters, {total} words")
    return {
        "title": "Alicia en el país de las maravillas",
        "author": "Lewis Carroll",
        "translator": "Juan Gutiérrez Gili (1927)",
        "source": "Complete 1927 Spanish edition, Editorial Juventud",
        "sourceUrl": ALICE_PDF,
        "license": "Public domain in Spain: translator died in 1939; 80-year term expired 1 January 2020",
        "chapters": chapters,
        "totalWords": total
    }

def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "classic-eighty-days": build_around_world(),
        "classic-alice-wonderland": build_alice()
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Prepared full Spanish classics:")
    for key, book in data.items():
        print(f"- {key}: {len(book['chapters'])} chapters, {book['totalWords']} words")

if __name__ == "__main__":
    main()
