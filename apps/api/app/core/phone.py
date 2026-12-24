"""Phone numbers as people type them."""


def parse_mobile(text: str) -> str:
    """A typed number as addresses store it: ten digits, without +977, spaces or Nepali digits."""
    return "".join(str(int(ch)) for ch in text if ch.isdecimal())[-10:]
