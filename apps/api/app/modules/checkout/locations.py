"""Nepal's provinces and districts, and the delivery estimate rule (pure functions, no I/O).

The 7 provinces and 77 districts follow the 2015 constitution's federal structure. The delivery
tiers and the surcharges below are DEMO ASSUMPTIONS, not courier data: they are a simple,
explainable rule recorded in ADR 0005 and should be replaced if real delivery data is found.
"""

from dataclasses import dataclass
from enum import StrEnum


class Tier(StrEnum):
    VALLEY = "valley"  # Kathmandu valley: one delivery area
    CITY = "city"  # Terai and main highway hubs
    HILL = "hill"  # road-connected hill districts
    REMOTE = "remote"  # mountain districts with limited road access


@dataclass(frozen=True)
class Province:
    name_en: str
    name_ne: str
    districts: tuple[str, ...]


PROVINCES: tuple[Province, ...] = (
    Province(
        "Koshi",
        "कोशी",
        (
            "Bhojpur",
            "Dhankuta",
            "Ilam",
            "Jhapa",
            "Khotang",
            "Morang",
            "Okhaldhunga",
            "Panchthar",
            "Sankhuwasabha",
            "Solukhumbu",
            "Sunsari",
            "Taplejung",
            "Terhathum",
            "Udayapur",
        ),
    ),
    Province(
        "Madhesh",
        "मधेश",
        ("Bara", "Dhanusha", "Mahottari", "Parsa", "Rautahat", "Saptari", "Sarlahi", "Siraha"),
    ),
    Province(
        "Bagmati",
        "बागमती",
        (
            "Bhaktapur",
            "Chitwan",
            "Dhading",
            "Dolakha",
            "Kathmandu",
            "Kavrepalanchok",
            "Lalitpur",
            "Makwanpur",
            "Nuwakot",
            "Ramechhap",
            "Rasuwa",
            "Sindhuli",
            "Sindhupalchok",
        ),
    ),
    Province(
        "Gandaki",
        "गण्डकी",
        (
            "Baglung",
            "Gorkha",
            "Kaski",
            "Lamjung",
            "Manang",
            "Mustang",
            "Myagdi",
            "Nawalpur",
            "Parbat",
            "Syangja",
            "Tanahun",
        ),
    ),
    Province(
        "Lumbini",
        "लुम्बिनी",
        (
            "Arghakhanchi",
            "Banke",
            "Bardiya",
            "Dang",
            "Gulmi",
            "Kapilvastu",
            "Palpa",
            "Parasi",
            "Pyuthan",
            "Rolpa",
            "Rukum East",
            "Rupandehi",
        ),
    ),
    Province(
        "Karnali",
        "कर्णाली",
        (
            "Dailekh",
            "Dolpa",
            "Humla",
            "Jajarkot",
            "Jumla",
            "Kalikot",
            "Mugu",
            "Rukum West",
            "Salyan",
            "Surkhet",
        ),
    ),
    Province(
        "Sudurpashchim",
        "सुदूरपश्चिम",
        (
            "Achham",
            "Baitadi",
            "Bajhang",
            "Bajura",
            "Dadeldhura",
            "Darchula",
            "Doti",
            "Kailali",
            "Kanchanpur",
        ),
    ),
)

_VALLEY = frozenset({"Kathmandu", "Lalitpur", "Bhaktapur"})
_CITY = frozenset(
    {
        "Jhapa",
        "Morang",
        "Sunsari",
        "Saptari",
        "Siraha",
        "Dhanusha",
        "Mahottari",
        "Sarlahi",
        "Rautahat",
        "Bara",
        "Parsa",
        "Chitwan",
        "Makwanpur",
        "Kavrepalanchok",
        "Kaski",
        "Tanahun",
        "Nawalpur",
        "Parasi",
        "Rupandehi",
        "Kapilvastu",
        "Dang",
        "Banke",
        "Bardiya",
        "Surkhet",
        "Kailali",
        "Kanchanpur",
    }
)
_REMOTE = frozenset(
    {
        "Humla",
        "Dolpa",
        "Mugu",
        "Jumla",
        "Kalikot",
        "Bajura",
        "Bajhang",
        "Darchula",
        "Manang",
        "Mustang",
        "Solukhumbu",
        "Taplejung",
        "Rukum East",
    }
)

DISTRICT_PROVINCE: dict[str, str] = {d: p.name_en for p in PROVINCES for d in p.districts}
_LOOKUP: dict[str, str] = {d.casefold(): d for d in DISTRICT_PROVINCE}

# Where a seller with no recorded dispatch district is assumed to ship from.
DEFAULT_ORIGIN = "Kathmandu"


def canonical_district(name: str | None) -> str | None:
    """The district's canonical spelling, or None if it is not one of the 77."""
    if not name:
        return None
    return _LOOKUP.get(name.strip().casefold())


def tier(district: str) -> Tier:
    if district in _VALLEY:
        return Tier.VALLEY
    if district in _CITY:
        return Tier.CITY
    if district in _REMOTE:
        return Tier.REMOTE
    return Tier.HILL


class Zone(StrEnum):
    LOCAL = "local"  # same district, or both inside Kathmandu valley
    CITY = "city"
    HILL = "hill"
    REMOTE = "remote"


@dataclass(frozen=True)
class ZoneRule:
    extra_days_min: int
    extra_days_max: int
    surcharge_paisa: int
    cod_allowed: bool


# Demo assumptions (ADR 0005): longer and costlier the further from road and courier hubs.
ZONE_RULES: dict[Zone, ZoneRule] = {
    Zone.LOCAL: ZoneRule(0, 0, 0, cod_allowed=True),
    Zone.CITY: ZoneRule(1, 1, 5_000, cod_allowed=True),
    Zone.HILL: ZoneRule(2, 2, 10_000, cod_allowed=True),
    # Cash collection on multi-day remote routes is the riskiest case, so COD is off there.
    Zone.REMOTE: ZoneRule(4, 6, 25_000, cod_allowed=False),
}


def zone_between(origin: str, destination: str) -> Zone:
    if origin == destination or (origin in _VALLEY and destination in _VALLEY):
        return Zone.LOCAL
    return {
        Tier.VALLEY: Zone.CITY,
        Tier.CITY: Zone.CITY,
        Tier.HILL: Zone.HILL,
        Tier.REMOTE: Zone.REMOTE,
    }[tier(destination)]


def estimated_zone(origin: str | None, destination: str) -> Zone:
    target = canonical_district(destination)
    if target is None:
        raise ValueError(f"unknown district: {destination!r}")
    return zone_between(canonical_district(origin) or DEFAULT_ORIGIN, target)


@dataclass(frozen=True)
class DeliveryEstimate:
    zone: Zone
    days_min: int
    days_max: int
    fee_paisa: int
    cod_available: bool


def estimate(
    *,
    origin: str | None,
    destination: str,
    days_min: int,
    days_max: int,
    base_fee_paisa: int,
    cod_offered: bool,
) -> DeliveryEstimate:
    """The seller's own delivery promise (days, fee, COD) adjusted for the buyer's district.

    The seller's stated days and fee apply within their own area; other zones add days and a
    surcharge. COD needs both the seller to offer it and the zone to allow it.
    """
    zone = estimated_zone(origin, destination)
    rule = ZONE_RULES[zone]
    return DeliveryEstimate(
        zone=zone,
        days_min=days_min + rule.extra_days_min,
        days_max=days_max + rule.extra_days_max,
        fee_paisa=base_fee_paisa + rule.surcharge_paisa,
        cod_available=cod_offered and rule.cod_allowed,
    )
