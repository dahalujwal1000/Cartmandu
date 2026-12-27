"""Makes the Android app's fonts (apps/android/app/src/main/res/font), see docs/android.md.

    uvx --from 'fonttools[woff]' python scripts/android_fonts.py FOLDER

FOLDER holds Hind-{Regular,SemiBold,Bold}.ttf and Mukta-{Regular,SemiBold,Bold}.ttf from Google
Fonts (SIL Open Font License). The reading font is Hind with Mukta's Nepali digits, because Hind
draws them as 0-9 and Android can't take single letters from a second font. The heading font is
the website's own cut, unpacked. Both carry a name of their own, as the licence asks.
"""

import sys
from pathlib import Path

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps/web/src/assets/fonts"
OUT = ROOT / "apps/android/app/src/main/res/font"
DIGITS = range(0x0966, 0x0970)
FAMILY = "Cartmandu Sans"


def rename(font: TTFont, family: str, style: str) -> None:
    names = {
        1: family,
        3: f"{family} {style}",
        4: f"{family} {style}",
        6: f"{family}-{style}",
    }
    table = font["name"]
    for record in list(table.names):
        if record.nameID in (16, 17, 21, 22, 25):
            table.removeNames(nameID=record.nameID)
        elif record.nameID in names:
            text = names[record.nameID]
            record.string = text.replace(" ", "") if record.nameID == 6 else text


def reading_font(folder: Path, style: str, file: str) -> None:
    font, digits = (
        TTFont(folder / f"Hind-{style}.ttf"),
        TTFont(folder / f"Mukta-{style}.ttf"),
    )
    if font["head"].unitsPerEm != digits["head"].unitsPerEm:
        raise SystemExit("Hind and Mukta are drawn on different grids")
    options = Options()
    options.hinting = False
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    everything = Subsetter(options)
    everything.populate(unicodes=font.getBestCmap())
    everything.subset(font)

    source, theirs = digits.getGlyphSet(), digits.getBestCmap()
    order = font.getGlyphOrder()
    for code in DIGITS:
        outline = DecomposingRecordingPen(source)
        source[theirs[code]].draw(outline)
        pen = TTGlyphPen(None)
        outline.replay(pen)
        name = f"nepali{code:04X}"
        order = [*order, name]
        font["glyf"].glyphs[name] = pen.glyph()
        font["hmtx"][name] = digits["hmtx"][theirs[code]]
        for table in font["cmap"].tables:
            if table.isUnicode():
                table.cmap[code] = name
    font.setGlyphOrder(order)
    font["glyf"].glyphOrder = order
    if "GDEF" in font and font["GDEF"].table.GlyphClassDef:
        for code in DIGITS:
            font["GDEF"].table.GlyphClassDef.classDefs[f"nepali{code:04X}"] = 1
    rename(font, FAMILY, style)
    font.save(OUT / file)


def main() -> None:
    folder = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    for style, file in (
        ("Regular", "sans_400"),
        ("SemiBold", "sans_600"),
        ("Bold", "sans_700"),
    ):
        reading_font(folder, style, f"{file}.ttf")
    for weight in (700, 900):
        heading = TTFont(WEB / f"cartmandu-serif-{weight}.woff2")
        heading.flavor = None
        heading.save(OUT / f"serif_{weight}.ttf")
    for file in sorted(OUT.glob("*.ttf")):
        print(f"{file.name}  {file.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
