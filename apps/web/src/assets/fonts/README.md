# Fonts

Hind, Merriweather and Mukta are under the SIL Open Font License 1.1 (`OFL-*.txt`), from Google Fonts.
A page loads only the files whose letters it shows (`src/styles/fonts.css`).

| Files               | What they are                                                                                                                                                   | Made with                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `hind-*`            | All of Hind, without its hints for old Windows screens: half the size, the same letters                                                                         | `pyftsubset FILE --glyphs='*' --unicodes='*' --layout-features='*' --name-IDs='*' --no-hinting --flavor=woff2` |
| `cartmandu-serif-*` | Headings: Merriweather in weights 700 and 900 with the letters the shop uses. Merriweather's licence reserves its name for the original, so the cut has its own | `uv run scripts/cut_heading_font.py`                                                                           |
| `merriweather-*`    | The published files, unchanged. Only for rare letters in a heading, such as é                                                                                   |                                                                                                                |
| `digits-*`          | The ten Nepali digits ०–९ of Mukta, because Hind draws them as 0–9                                                                                              | `pyftsubset --unicodes=U+0966-096F`                                                                            |

`pyftsubset` comes with fontTools: `uvx --from 'fonttools[woff]' pyftsubset …`.
