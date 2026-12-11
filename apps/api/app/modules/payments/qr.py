"""QR codes as SVG for the Fonepay mock (Nepal roadmap N5, decision D1: the `segno` library).

The code only ever holds a URL of this app's own mock payment page: no merchant data, no money.
"""

import io

import segno


def qr_svg(text: str) -> str:
    """An SVG QR code for `text`, medium error correction, dark on light, 4-module quiet zone."""
    out = io.BytesIO()
    segno.make_qr(text, error="m").save(
        out, kind="svg", scale=6, border=4, dark="#0b1f3a", light="#ffffff", xmldecl=False
    )
    return out.getvalue().decode("utf-8")
