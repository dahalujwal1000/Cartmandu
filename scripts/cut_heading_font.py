#!/usr/bin/env python3
# /// script
# requires-python = ">=3.12"
# dependencies = ["fonttools[woff]==4.61.1"]
# ///
"""Make the heading font files from Merriweather: two weights, only the letters the shop uses.

Usage: uv run scripts/cut_heading_font.py

The published file holds every weight from 300 to 900 and 290 letter shapes (98 KB). Headings use
700 and, in ads, 900 (21 KB each). The result has its own name, because Merriweather's licence
reserves that name for the original (apps/web/src/assets/fonts/OFL-merriweather.txt).
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

FONTS = Path(__file__).parents[1] / "apps/web/src/assets/fonts"
NAME = "Cartmandu Serif"
WEIGHTS = {700: "Bold", 900: "Black"}
# The same characters as in the unicode-range of src/styles/fonts.css.
LETTERS = [
    *range(0x20, 0x7F),
    *(0xA0, 0xA9, 0xAE, 0xB0, 0xB7, 0xD7),
    *(0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2122, 0x2212),
]
FEATURES = ["kern", "liga", "calt", "ccmp", "locl", "tnum", "pnum"]


def cut(weight: int, style: str) -> Path:
    font = instancer.instantiateVariableFont(
        TTFont(FONTS / "merriweather-latin.woff2"), {"wght": weight}
    )
    options = subset.Options(layout_features=FEATURES, name_IDs=["*"])
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=LETTERS)
    subsetter.subset(font)

    names = {
        1: NAME,
        3: f"{NAME} {style}",
        4: f"{NAME} {style}",
        6: f"{NAME.replace(' ', '')}-{style}",
        16: NAME,
        17: style,
    }
    for record in font["name"].names:
        record.string = names.get(record.nameID, record.string)

    font.flavor = "woff2"
    path = FONTS / f"cartmandu-serif-{weight}.woff2"
    font.save(path)
    return path


if __name__ == "__main__":
    for weight, style in WEIGHTS.items():
        path = cut(weight, style)
        print(f"{path.name}: {path.stat().st_size / 1000:.0f} KB")
