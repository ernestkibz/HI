"""Validate the Office files HI writes with independent Python libraries.

Run after scripts/export-office-samples.ts:
    npx tsx scripts/export-office-samples.ts
    python scripts/validate_office_samples.py

Requires python-docx, openpyxl and python-pptx (development-time only; they are
not part of the HI application).
"""
import sys
import zipfile

OUT = "validate"
failures = []


def check(condition, message):
    print(("ok   " if condition else "FAIL ") + message)
    if not condition:
        failures.append(message)


for name in ["hi-writer-sample.docx", "hi-sheets-sample.xlsx", "hi-slides-sample.pptx"]:
    try:
        with zipfile.ZipFile(f"{OUT}/{name}") as archive:
            bad = archive.testzip()
            check(bad is None, f"{name}: zip is readable and every CRC matches")
    except Exception as error:  # noqa: BLE001
        check(False, f"{name}: could not open as a zip ({error})")

try:
    import docx

    document = docx.Document(f"{OUT}/hi-writer-sample.docx")
    styles = [paragraph.style.name for paragraph in document.paragraphs]
    texts = [paragraph.text for paragraph in document.paragraphs]
    check(len(document.paragraphs) == 6, "docx: python-docx reads six paragraphs (table comment anchor and image paragraph included)")
    check(
        styles == ["Title", "Heading 1", "Normal", "Quote", "Normal", "Normal"],
        "docx: paragraph styles map to Title, Heading 1, Normal, Quote, Normal, Normal",
    )
    check(texts[4] == "", "docx: table comment anchor paragraph is empty")
    check(
        texts[2] == 'A normal paragraph with two\nlines and a <tag> & quote "x".',
        "docx: line break and escaped characters survive",
    )
    check(len(document.tables) == 1, "docx: python-docx reads one table")
    table = document.tables[0]
    check(
        [[cell.text for cell in row.cells] for row in table.rows]
        == [["Metric", "Value"], ["Latency", "42"]],
        "docx: table cells and row order survive",
    )
    check(len(document.inline_shapes) == 1, "docx: python-docx reads one inline image")
    blob = document.part.related_parts[document.inline_shapes[0]._inline.graphic.graphicData.pic.blipFill.blip.embed]
    check(blob.content_type == "image/png", "docx: inline image part is a PNG")
    section = document.sections[0]
    check(abs(section.page_width.mm - 279.4) < 1, "docx: section width is Letter landscape")
    check(section.orientation == 1, "docx: section orientation is landscape")
    check(abs(section.top_margin.mm - 12) < 0.5, "docx: top margin is 12 mm")
    check(section.header.paragraphs[0].text == "HI validation header", "docx: header text read")
    check(section.footer.paragraphs[0].text == "HI validation footer", "docx: footer text read")
    import zipfile
    with zipfile.ZipFile(f"{OUT}/hi-writer-sample.docx") as package:
        check("word/comments.xml" in package.namelist(), "docx: comments part is present")
        comments_xml = package.read("word/comments.xml").decode("utf-8")
        check("HI Reviewer" in comments_xml, "docx: comment author read")
        check("Check this paragraph." in comments_xml, "docx: comment text read")
        check("Check the table numbers." in comments_xml, "docx: comment on table read")
        check("Replace the placeholder image." in comments_xml, "docx: comment on image read")
        check(comments_xml.count("<w:comment ") == 3, "docx: three comments written")
        check('w15:done="1"' in comments_xml, "docx: resolved comment flag present")
        document_xml = package.read("word/document.xml").decode("utf-8")
        check(
            "commentRangeStart" in document_xml and "commentReference" in document_xml,
            "docx: comment anchor markup present",
        )
        check(document_xml.count("commentRangeStart") == 3, "docx: three comment ranges written")
        check(document_xml.count("commentReference") == 3, "docx: three comment references written")
        table_start = document_xml.index("<w:tbl>")
        table_end = document_xml.index("</w:tbl>") + len("</w:tbl>")
        table_anchor = document_xml.rfind("commentRangeStart", 0, table_start)
        check(table_anchor != -1, "docx: table comment range starts before the table")
        check("commentReference" in document_xml[table_end:table_end + 200], "docx: table comment reference follows the table")
except ImportError:
    check(False, "docx: python-docx is not installed")
except Exception as error:  # noqa: BLE001
    check(False, f"docx: python-docx could not read the file ({error})")

try:
    import openpyxl

    workbook = openpyxl.load_workbook(f"{OUT}/hi-sheets-sample.xlsx", data_only=False)
    check(workbook.sheetnames == ["Sheet1", "Detail"], "xlsx: workbook lists both sheets in order")
    check(workbook.properties.title == "HI validation sample", "xlsx: workbook title read")
    sheet = workbook["Sheet1"]
    check(sheet.title == "Sheet1", "xlsx: sheet name is Sheet1")
    check(sheet["A1"].value == "Item", "xlsx: inline string read")
    check(sheet["B2"].value == 2, "xlsx: number read")
    check(sheet["B3"].value == "=SUM(B2:B2)*3", "xlsx: formula read")
    check(sheet["B4"].value == '=B2&"x"', 'xlsx: formula with quoted text read')
    check(sheet["B5"].value == "=Detail!B2*2", "xlsx: cross-sheet formula read")
    cached_book = openpyxl.load_workbook(f"{OUT}/hi-sheets-sample.xlsx", data_only=True)
    cached = cached_book["Sheet1"]
    check(cached["B3"].value == 6, "xlsx: cached value for =SUM(B2:B2)*3 is 6")
    check(cached["B5"].value == 10, "xlsx: cached value for =Detail!B2*2 is 10")
    detail = workbook["Detail"]
    check(detail["A2"].value == "Total", "xlsx: second sheet content read")
    check(detail["B2"].value == "=Sheet1!B2+3", "xlsx: second sheet formula read")
    check(cached_book["Detail"]["B2"].value == 5, "xlsx: cached value on second sheet is 5")
    check(len(sheet._charts) == 1, "xlsx: openpyxl reads one native chart on Sheet1")
    chart = sheet._charts[0]
    check(type(chart).__name__ == "BarChart", "xlsx: chart is a BarChart")
    check(chart.title is not None, "xlsx: chart title is present")
    check(
        len(chart.series) == 1
        and chart.series[0].val.numRef.f.replace("'", "") == "Sheet1!$B$2:$B$3",
        "xlsx: series values reference Sheet1!$B$2:$B$3",
    )
    check(
        chart.series[0].cat.strRef.f.replace("'", "") == "Sheet1!$A$2:$A$3",
        "xlsx: categories reference Sheet1!$A$2:$A$3",
    )
    check(len(detail._charts) == 1, "xlsx: openpyxl reads one native chart on Detail")
    detail_chart = detail._charts[0]
    check(type(detail_chart).__name__ == "LineChart", "xlsx: Detail chart is a LineChart")
    check(
        detail_chart.series[0].val.numRef.f.replace("'", "") == "Detail!$B$1:$B$2",
        "xlsx: Detail chart values reference Detail!$B$1:$B$2",
    )
    check(sheet["A1"].font.bold is True, "xlsx: A1 font is bold")
    check(sheet["B1"].font.bold is True and sheet["B1"].font.italic is True, "xlsx: B1 font is bold and italic")
    check(sheet["B2"].number_format == "$#,##0.00", "xlsx: B2 is currency formatted")
    check(sheet["B3"].font.bold is True and sheet["B3"].number_format == "#,##0.00", "xlsx: B3 is bold and number formatted")
    check(sheet["C1"].value is None and sheet["C1"].number_format == "0.0%", "xlsx: empty styled C1 keeps its percent format")
    check(detail["B2"].font.italic is True and detail["B2"].number_format == "#,##0.00", "xlsx: Detail B2 is italic and number formatted")
except ImportError:
    check(False, "xlsx: openpyxl is not installed")
except Exception as error:  # noqa: BLE001
    check(False, f"xlsx: openpyxl could not read the file ({error})")

try:
    from pptx import Presentation

    presentation = Presentation(f"{OUT}/hi-slides-sample.pptx")
    check(len(presentation.slides) == 2, "pptx: python-pptx reads two slides")
    texts = [
        [shape.text_frame.text for shape in slide.shapes if shape.has_text_frame and shape.text_frame.text]
        for slide in presentation.slides
    ]
    check(
        texts[0] == ["First slide", "First point\nSecond point"],
        "pptx: slide title and multi-line body survive",
    )
    check(texts[1] == ["Second slide", "Only line"], "pptx: second slide text read")
    check("EEF4FD" in presentation.slides[0]._element.xml, "pptx: slide background color is present")
    shapes = [s for s in presentation.slides[0].shapes if s.name == "HI Shape box"]
    check(len(shapes) == 1, "pptx: native rectangle shape read")
    check(str(shapes[0].fill.fore_color.rgb) == "1D4ED8", "pptx: shape fill color is 1D4ED8")
except ImportError:
    check(False, "pptx: python-pptx is not installed")
except Exception as error:  # noqa: BLE001
    check(False, f"pptx: python-pptx could not read the file ({error})")

try:
    from pypdf import PdfReader

    reader = PdfReader(f"{OUT}/hi-writer-sample.pdf")
    check(len(reader.pages) == 1, "pdf: pypdf reads one page")
    page_text = reader.pages[0].extract_text()
    check("HI validation sample" in page_text, "pdf: title text is extractable")
    check(
        "A normal paragraph with text (and parentheses)." in page_text,
        "pdf: paragraph text is extractable",
    )
    check("Latency" in page_text and "42" in page_text, "pdf: table cell text is extractable")
    check("Comments" in page_text, "pdf: comments section heading is extractable")
    check(
        "PDF review note." in page_text and "Table note." in page_text,
        "pdf: comment texts are extractable",
    )
    check(
        "HI Reviewer" in page_text and "(resolved)" in page_text,
        "pdf: comment author and resolved state are extractable",
    )

    slides_reader = PdfReader(f"{OUT}/hi-slides-sample.pdf")
    check(len(slides_reader.pages) == 2, "slides pdf: pypdf reads two landscape pages")
    check(
        abs(float(slides_reader.pages[0].mediabox.width) - 720) < 0.5
        and abs(float(slides_reader.pages[0].mediabox.height) - 405) < 0.5,
        "slides pdf: page is 720x405 points (16:9)",
    )
    first_text = slides_reader.pages[0].extract_text()
    second_text = slides_reader.pages[1].extract_text()
    check("First slide" in first_text, "slides pdf: first slide title is extractable")
    check(
        "First point" in first_text and "Second point" in first_text,
        "slides pdf: first slide body lines are extractable",
    )
    check("Second slide" in second_text, "slides pdf: second slide title is extractable")
except ImportError:
    check(False, "pdf: pypdf is not installed")
except Exception as error:  # noqa: BLE001
    check(False, f"pdf: pypdf could not read the file ({error})")

if failures:
    print(f"\n{len(failures)} check(s) failed")
    sys.exit(1)
print("\nAll independent Office validations passed")
