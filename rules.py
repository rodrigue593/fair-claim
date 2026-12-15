"""Compensation rules for flight and rail delays in the EU.

Ported from the Fair Claim website (rules.js / script.js). Every number comes
from the cited legal text: Regulation (EC) 261/2004, Regulation (EU) 2021/782
and the SNCF G30 guarantee. Pure functions, no network, no side effects.
"""
from __future__ import annotations

from math import asin, cos, radians, sin, sqrt

SOURCES = {
    "eu261": "https://eur-lex.europa.eu/eli/reg/2004/261/oj",
    "eu_rail": "https://eur-lex.europa.eu/eli/reg/2021/782/oj",
    "sncf_g30": "https://www.sncf-voyageurs.com/fr/contactez-nous/en-cas-de-retard/tgv-inoui-intercites/",
}

# code, name, city, country, lat, lon, EU 261 applies to departures
_AIRPORTS = [
    ("LYS", "Lyon Saint-Exupéry", "Lyon", "France", 45.7256, 5.0811, True),
    ("CDG", "Paris Charles de Gaulle", "Paris", "France", 49.0097, 2.5479, True),
    ("ORY", "Paris Orly", "Paris", "France", 48.7262, 2.3652, True),
    ("NCE", "Nice Côte d'Azur", "Nice", "France", 43.6584, 7.2159, True),
    ("MRS", "Marseille Provence", "Marseille", "France", 43.4393, 5.2214, True),
    ("TLS", "Toulouse-Blagnac", "Toulouse", "France", 43.6291, 1.3638, True),
    ("BOD", "Bordeaux-Mérignac", "Bordeaux", "France", 44.8283, -0.7156, True),
    ("NTE", "Nantes Atlantique", "Nantes", "France", 47.1532, -1.6107, True),
    ("AMS", "Amsterdam Schiphol", "Amsterdam", "Netherlands", 52.3105, 4.7683, True),
    ("FRA", "Frankfurt", "Frankfurt", "Germany", 50.0379, 8.5622, True),
    ("MUC", "Munich", "Munich", "Germany", 48.3538, 11.7861, True),
    ("BER", "Berlin Brandenburg", "Berlin", "Germany", 52.3667, 13.5033, True),
    ("MAD", "Madrid-Barajas", "Madrid", "Spain", 40.4983, -3.5676, True),
    ("BCN", "Barcelona-El Prat", "Barcelona", "Spain", 41.2974, 2.0833, True),
    ("LIS", "Lisbon Humberto Delgado", "Lisbon", "Portugal", 38.7742, -9.1342, True),
    ("FCO", "Rome Fiumicino", "Rome", "Italy", 41.8003, 12.2389, True),
    ("MXP", "Milan Malpensa", "Milan", "Italy", 45.6306, 8.7281, True),
    ("ATH", "Athens", "Athens", "Greece", 37.9364, 23.9445, True),
    ("VIE", "Vienna", "Vienna", "Austria", 48.1103, 16.5697, True),
    ("BRU", "Brussels", "Brussels", "Belgium", 50.9014, 4.4844, True),
    ("CPH", "Copenhagen", "Copenhagen", "Denmark", 55.6180, 12.6508, True),
    ("ARN", "Stockholm Arlanda", "Stockholm", "Sweden", 59.6519, 17.9186, True),
    ("HEL", "Helsinki-Vantaa", "Helsinki", "Finland", 60.3172, 24.9633, True),
    ("DUB", "Dublin", "Dublin", "Ireland", 53.4264, -6.2499, True),
    ("WAW", "Warsaw Chopin", "Warsaw", "Poland", 52.1657, 20.9671, True),
    ("PRG", "Prague", "Prague", "Czechia", 50.1008, 14.2600, True),
    ("BUD", "Budapest", "Budapest", "Hungary", 47.4369, 19.2556, True),
    ("ZRH", "Zurich", "Zurich", "Switzerland", 47.4582, 8.5555, True),
    ("GVA", "Geneva", "Geneva", "Switzerland", 46.2381, 6.1090, True),
    ("OSL", "Oslo Gardermoen", "Oslo", "Norway", 60.1976, 11.1004, True),
    ("PTP", "Pointe-à-Pitre", "Pointe-à-Pitre", "France (Guadeloupe)", 16.2653, -61.5318, True),
    ("FDF", "Fort-de-France", "Fort-de-France", "France (Martinique)", 14.5910, -60.9956, True),
    ("RUN", "Saint-Denis Roland Garros", "Saint-Denis", "France (La Réunion)", -20.8871, 55.5103, True),
    ("LHR", "London Heathrow", "London", "United Kingdom", 51.4700, -0.4543, False),
    ("LGW", "London Gatwick", "London", "United Kingdom", 51.1537, -0.1821, False),
    ("IST", "Istanbul", "Istanbul", "Türkiye", 41.2753, 28.7519, False),
    ("RAK", "Marrakesh Menara", "Marrakesh", "Morocco", 31.6069, -8.0363, False),
    ("CMN", "Casablanca Mohammed V", "Casablanca", "Morocco", 33.3675, -7.5899, False),
    ("ALG", "Algiers Houari Boumediene", "Algiers", "Algeria", 36.6910, 3.2154, False),
    ("TUN", "Tunis-Carthage", "Tunis", "Tunisia", 36.8510, 10.2272, False),
    ("DSS", "Dakar Blaise Diagne", "Dakar", "Senegal", 14.6700, -17.0733, False),
    ("TLV", "Tel Aviv Ben Gurion", "Tel Aviv", "Israel", 32.0114, 34.8867, False),
    ("DXB", "Dubai", "Dubai", "United Arab Emirates", 25.2532, 55.3657, False),
    ("JFK", "New York JFK", "New York", "United States", 40.6413, -73.7781, False),
    ("YUL", "Montréal-Trudeau", "Montreal", "Canada", 45.4706, -73.7408, False),
]
AIRPORTS = {a[0]: dict(zip(("code", "name", "city", "country", "lat", "lon", "eu261"), a)) for a in _AIRPORTS}

CAUSES = {
    "technical": ("Technical problem with the aircraft", False),
    "airline_staff_strike": ("Strike by the airline's own staff", False),
    "crew_shortage": ("Crew shortage or scheduling", False),
    "knock_on_delay": ("Earlier delay of the same aircraft", False),
    "bad_weather": ("Bad weather", True),
    "air_traffic_control": ("Air traffic control restriction or strike", True),
    "security": ("Security risk", True),
    "bird_strike": ("Bird strike", True),
    "unknown": ("Not told / unknown", None),
}

RAIL_SCHEMES = {
    "sncf_g30": {
        "label": "SNCF TGV INOUI or Intercités (France), G30 guarantee",
        "tiers": [(30, 25), (120, 50), (180, 75)],
        "deadline": "Claim within 90 days, online at tout-oui.sncf.com.",
        "source": SOURCES["sncf_g30"],
    },
    "eu_rail": {
        "label": "Any other EU rail operator, Regulation (EU) 2021/782",
        "tiers": [(60, 25), (120, 50)],
        "deadline": "Most operators ask for claims within 3 months; payment within one month.",
        "source": SOURCES["eu_rail"],
    },
}


class ToolInputError(ValueError):
    """Bad arguments from the model. The message is sent back to it."""


def find_airport(query: str) -> list[dict]:
    """Match an IATA code, airport name or city. Returns [] when nothing matches."""
    q = (query or "").strip().lower()
    if not q:
        return []
    if q.upper() in AIRPORTS:
        return [AIRPORTS[q.upper()]]
    return [a for a in AIRPORTS.values() if q in a["city"].lower() or q in a["name"].lower()]


def distance_km(a: dict, b: dict) -> int:
    lat1, lon1, lat2, lon2 = map(radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return round(2 * 6371 * asin(sqrt(h)))


def _int(v, field):
    if v is None or v == "":
        return None
    try:
        return int(float(v))
    except (TypeError, ValueError):
        raise ToolInputError(f"{field} must be a number.") from None


def _num(v, field):
    try:
        return float(v)
    except (TypeError, ValueError):
        raise ToolInputError(f"{field} must be a number.") from None


def _airport(code: str, field: str) -> dict:
    """Accept an IATA code, a city or an airport name. Ambiguous names are sent back to the model."""
    a = AIRPORTS.get((code or "").strip().upper())
    if a:
        return a
    matches = find_airport(code)
    if len(matches) == 1:
        return matches[0]
    if matches:
        options = ", ".join(f'{m["code"]} ({m["name"]})' for m in matches)
        raise ToolInputError(f'"{code}" matches several airports for {field}: {options}. Ask the user which one.')
    raise ToolInputError(f'Unknown airport "{code}" for {field}.')


def check_flight_claim(from_code: str, to_code: str, disruption: str, arrival_delay_minutes: int | None = None,
                       notice_days: int | None = None, cause: str = "unknown", eu_carrier: bool = False) -> dict:
    """EU 261/2004 compensation for one flight."""
    arrival_delay_minutes = _int(arrival_delay_minutes, "arrival_delay_minutes")
    notice_days = _int(notice_days, "notice_days")
    src, dst = _airport(from_code, "from_code"), _airport(to_code, "to_code")
    if src["code"] == dst["code"]:
        raise ToolInputError("Departure and arrival airports must differ.")
    if disruption not in ("delay", "cancellation", "denied_boarding"):
        raise ToolInputError("disruption must be delay, cancellation or denied_boarding.")
    if disruption == "delay" and (arrival_delay_minutes is None or arrival_delay_minutes < 0):
        raise ToolInputError("For a delay, give arrival_delay_minutes at the final destination.")
    if disruption == "cancellation" and (notice_days is None or notice_days < 0):
        raise ToolInputError("For a cancellation, give notice_days (days of notice before departure).")
    cause = cause if cause in CAUSES else "unknown"
    km = distance_km(src, dst)
    intra_eu = src["eu261"] and dst["eu261"]
    covered = src["eu261"] or (dst["eu261"] and eu_carrier)
    out = {"route": f'{src["code"]} → {dst["code"]}', "distance_km": km, "disruption": disruption,
           "cause": CAUSES[cause][0], "eligible": False, "amount_eur": 0, "reasons": [], "source": SOURCES["eu261"]}
    r = out["reasons"]
    if not covered:
        r.append("EU 261 does not cover this route (or the airline is not EU-licensed on an inbound flight).")
        return out
    full = 250 if km <= 1500 else 400 if (intra_eu or km <= 3500) else 600
    r.append(f"Distance {km} km: band €{full}.")
    amount = 0
    if disruption == "delay":
        m = arrival_delay_minutes
        if m < 180:
            r.append(f"Arrived {m} min late: under 3 hours, no compensation (meals may still be owed).")
        else:
            amount = 300 if (full == 600 and m < 240) else full
            r.append(f"Arrived {m // 60} h {m % 60:02d} late: 3 hours or more.")
    elif disruption == "cancellation":
        if notice_days >= 14:
            r.append("Told 14 days or more before: no compensation, refund or re-routing still owed.")
        else:
            amount = full
            r.append("Told under 14 days before departure.")
    else:
        amount = full
        r.append("Denied boarding against your will.")
    extraordinary = CAUSES[cause][1]
    if amount and extraordinary:
        r.append(f'{CAUSES[cause][0]} usually counts as an extraordinary circumstance: the airline can refuse. Ask it to prove it.')
        out["amount_if_not_extraordinary_eur"] = amount
        amount = 0
    out["eligible"] = amount > 0
    out["amount_eur"] = amount
    return out


def check_rail_claim(scheme: str, ticket_price_eur: float, delay_minutes: int) -> dict:
    """Rail delay compensation under SNCF G30 or EU 2021/782."""
    s = RAIL_SCHEMES.get(scheme)
    ticket_price_eur = _num(ticket_price_eur, "ticket_price_eur")
    delay_minutes = _int(delay_minutes, "delay_minutes")
    if not s:
        raise ToolInputError(f'Unknown scheme "{scheme}". Use sncf_g30 or eu_rail.')
    if not ticket_price_eur or ticket_price_eur <= 0:
        raise ToolInputError("ticket_price_eur must be more than 0.")
    if delay_minutes is None or delay_minutes < 0:
        raise ToolInputError("delay_minutes must be 0 or more.")
    pct = 0
    for minimum, p in s["tiers"]:
        if delay_minutes >= minimum:
            pct = p
    amount = round(ticket_price_eur * pct / 100, 2)
    return {"scheme": s["label"], "delay_minutes": delay_minutes, "percent": pct, "amount_eur": amount,
            "eligible": amount > 0, "deadline": s["deadline"], "source": s["source"]}


def draft_claim_letter(passenger_name: str, company: str, journey: str, date: str, amount_eur: float,
                       legal_basis: str) -> dict:
    """Plain claim letter the passenger sends themselves. Sends nothing."""
    amount_eur = _num(amount_eur, "amount_eur")
    text = (f"To {company},\n\nOn {date} I travelled on {journey}. Under {legal_basis}, I am entitled to "
            f"€{amount_eur:g} in compensation. Please pay it within 30 days to the bank account I will "
            f"provide on request.\n\nThank you,\n{passenger_name}")
    return {"letter": text, "note": "Nothing was sent. Copy the letter and send it to the company yourself."}
