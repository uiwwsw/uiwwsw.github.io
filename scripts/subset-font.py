"""Split the full SUITE variable font into small files by how often they are needed.

Needs fonttools and brotli:  pip install fonttools brotli
Run from the repository root after `npm run prepare-content`:
    python3 scripts/subset-font.py

  first   Latin, symbols and the Hangul of the interface, article titles and
          summaries; preloaded
  more    the remaining characters used in article bodies
  common  the rest of the 2,350 everyday Hangul syllables (KS X 1001)
  (full)  the untouched font, for anything else

A browser downloads a file only when the page shows one of its characters, so
new writing keeps working without a rerun; rerunning just moves its characters
into the small files. The unicode-range lines between the markers in the two
stylesheets are rewritten to match.
"""
import pathlib
import re

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public/fonts/SUITE-Variable.ttf"
FONTS = ROOT / "public/fonts"
STYLESHEETS = [ROOT / "src/index.css", ROOT / "public/reading.css"]
SUFFIXES = {".js", ".jsx", ".json", ".html", ".css"}
BODIES = {"velog-context.json", "velog-words.json"}
# A subset is a Modified Version under the OFL, so it may not carry the
# Reserved Font Name.
FAMILY = "Writing Sans"


def characters(entries, skip=()):
    points = set()
    for entry in entries:
        path = ROOT / entry
        for file in [path] if path.is_file() else sorted(path.rglob("*")):
            if file.is_file() and file.suffix in SUFFIXES and file.name not in skip:
                points |= {ord(c) for c in file.read_text("utf8") if ord(c) >= 0x20}
    return points


def everyday_hangul():
    points = set()
    for lead in range(0xB0, 0xC9):
        for trail in range(0xA1, 0xFF):
            try:
                points.add(ord(bytes([lead, trail]).decode("euc_kr")))
            except UnicodeDecodeError:
                pass
    return points


def ranges(points):
    out = []
    ordered = sorted(points)
    start = previous = ordered[0]
    for point in ordered[1:] + [None]:
        if point is not None and point == previous + 1:
            previous = point
            continue
        out.append(f"U+{start:X}" if start == previous else f"U+{start:X}-{previous:X}")
        start = previous = point
    return out


def build(name, points):
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = [0, 13, 14]
    font = subset.load_font(str(SOURCE), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=points)
    subsetter.subset(font)
    label = f"{FAMILY} {name.capitalize()}"
    for name_id, value in ((1, label), (4, label), (6, label.replace(" ", ""))):
        font["name"].setName(value, name_id, 3, 1, 0x409)
    output = FONTS / f"writing-sans-{name}.woff2"
    subset.save_font(font, str(output), options)
    return output.stat().st_size // 1024


def css(points):
    lines = []
    row = "   "
    for item in ranges(points):
        if len(row) + len(item) + 2 > 78:
            lines.append(row.rstrip())
            row = "   "
        row += f" {item},"
    lines.append(row.rstrip().rstrip(","))
    return "  unicode-range:\n" + "\n".join(lines) + ";\n"


def main():
    if not (ROOT / "src/data/velog-index.json").exists():
        raise SystemExit("Run `npm run prepare-content` first.")
    available = set(TTFont(SOURCE).getBestCmap())
    # Everything that is not Hangul is small, so it all rides in the first
    # file and the larger files only ever answer for Hangul.
    letters = {point for point in available if not 0xAC00 <= point <= 0xD7A3}
    first = (characters(["src", "scripts/lib", "public/reading.css"], BODIES)
             & available) | letters
    more = (characters(["src/data"]) & available) - first
    sets = {"first": first, "more": more,
            "common": (everyday_hangul() & available) - first - more}
    for name, points in sets.items():
        print(f"{name}: {len(points)} characters, {build(name, points)} KB")
    for sheet in STYLESHEETS:
        text = sheet.read_text("utf8")
        for name in ("first", "more"):
            marker = re.compile(
                rf"(  /\* {name}-range:start \*/\n).*?(  /\* {name}-range:end \*/)",
                re.S,
            )
            text, count = marker.subn(
                lambda m, block=css(sets[name]): m.group(1) + block + m.group(2), text
            )
            if count != 1:
                raise SystemExit(f"{sheet}: {name}-range markers not found")
        sheet.write_text(text, "utf8")


if __name__ == "__main__":
    main()
