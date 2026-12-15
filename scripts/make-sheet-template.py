#!/usr/bin/env python3
"""Build template/image-attribution-log.xlsx and .csv: the Sheet a new user
imports into Google Sheets. The first tab must stay named Sheet1, and its
columns must match the row Code.gs appends (A to L)."""
import csv
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "template"

# (header, width, what fills it)
COLUMNS = [
    ("Timestamp", 20, "Time of capture (Apps Script)"),
    ("Name", 28, "Page title in camelCase, also the downloaded filename"),
    ("Source URL", 40, "The page you were on"),
    ("Photographer", 22, "From the Unsplash or Pexels API, or the page; UNKNOWN if neither"),
    ("License", 24, "The site's license name, or MANUAL CHECK REQUIRED"),
    ("Post title", 30, "Empty unless you run the optional title server"),
    ("Attribution", 60, "Ready-to-paste credit line"),
    ("status", 10, "staged at capture"),
    ("placed_in", 14, "Optional routing pipeline; leave empty"),
    ("placed_date", 14, "Optional routing pipeline; leave empty"),
    ("target", 14, "Optional routing pipeline; leave empty"),
    ("image_src", 40, "Direct image URL"),
]

def main():
    OUT.mkdir(exist_ok=True)
    headers = [c[0] for c in COLUMNS]
    with open(OUT / "image-attribution-log.csv", "w", newline="") as f:
        csv.writer(f).writerow(headers)

    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    bold = Font(name="Arial", bold=True, color="FFFFFF")
    fill = PatternFill("solid", fgColor="1F2937")
    for i, (h, w, _) in enumerate(COLUMNS, start=1):
        cell = ws.cell(row=1, column=i, value=h)
        cell.font, cell.fill = bold, fill
        ws.column_dimensions[cell.column_letter].width = w
    ws.freeze_panes = "A2"

    about = wb.create_sheet("About")
    about["A1"] = "Image Attribution Logger log"
    about["A1"].font = Font(name="Arial", bold=True, size=14)
    lines = [
        "Captures land on the tab named Sheet1, one row each. Keep that tab's name and its column order, because the web app writes to them.",
        "Set this file's ID as SHEET_ID in your Apps Script project's Script Properties. The ID is the part of the address between /d/ and /edit.",
        "Setup guide: https://github.com/owencorpening/oat-creditline#setup-about-10-minutes",
    ]
    for r, text in enumerate(lines, start=3):
        about.cell(row=r, column=1, value=text).alignment = Alignment(wrap_text=True)
    about.cell(row=7, column=1, value="Column").font = Font(name="Arial", bold=True)
    about.cell(row=7, column=2, value="Filled with").font = Font(name="Arial", bold=True)
    for r, (h, _, what) in enumerate(COLUMNS, start=8):
        about.cell(row=r, column=1, value=h)
        about.cell(row=r, column=2, value=what)
    about.column_dimensions["A"].width = 90
    about.column_dimensions["B"].width = 70
    for row in about.iter_rows():
        for c in row:
            if c.font.name != "Arial":
                c.font = Font(name="Arial", bold=c.font.bold, size=c.font.size)
    wb.save(OUT / "image-attribution-log.xlsx")

if __name__ == "__main__":
    main()
