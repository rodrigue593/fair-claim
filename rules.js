// Compensation rules and reference data. Every number here comes from the cited legal text.
// The page renders these facts and the assistant reads them through get_site_state.

export const SOURCES = {
  eu261: "https://eur-lex.europa.eu/eli/reg/2004/261/oj",
  eu261Guide: "https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm",
  euRail: "https://eur-lex.europa.eu/eli/reg/2021/782/oj",
  euRailGuide: "https://europa.eu/youreurope/citizens/travel/passenger-rights/rail/index_en.htm",
  sncfG30: "https://www.sncf-voyageurs.com/fr/contactez-nous/en-cas-de-retard/tgv-inoui-intercites/",
  sncfClaim: "https://tout-oui.sncf.com/",
};

// Airports: IATA code, name, country, latitude, longitude, and whether EU 261 applies
// to departures from it (EU, EEA, Switzerland, and EU outermost regions).
export const AIRPORTS = [
  ["LYS", "Lyon Saint-Exupéry", "France", 45.7256, 5.0811, true],
  ["CDG", "Paris Charles de Gaulle", "France", 49.0097, 2.5479, true],
  ["ORY", "Paris Orly", "France", 48.7262, 2.3652, true],
  ["NCE", "Nice Côte d'Azur", "France", 43.6584, 7.2159, true],
  ["MRS", "Marseille Provence", "France", 43.4393, 5.2214, true],
  ["TLS", "Toulouse-Blagnac", "France", 43.6291, 1.3638, true],
  ["BOD", "Bordeaux-Mérignac", "France", 44.8283, -0.7156, true],
  ["NTE", "Nantes Atlantique", "France", 47.1532, -1.6107, true],
  ["AMS", "Amsterdam Schiphol", "Netherlands", 52.3105, 4.7683, true],
  ["FRA", "Frankfurt", "Germany", 50.0379, 8.5622, true],
  ["MUC", "Munich", "Germany", 48.3538, 11.7861, true],
  ["BER", "Berlin Brandenburg", "Germany", 52.3667, 13.5033, true],
  ["MAD", "Madrid-Barajas", "Spain", 40.4983, -3.5676, true],
  ["BCN", "Barcelona-El Prat", "Spain", 41.2974, 2.0833, true],
  ["LIS", "Lisbon Humberto Delgado", "Portugal", 38.7742, -9.1342, true],
  ["FCO", "Rome Fiumicino", "Italy", 41.8003, 12.2389, true],
  ["MXP", "Milan Malpensa", "Italy", 45.6306, 8.7281, true],
  ["ATH", "Athens", "Greece", 37.9364, 23.9445, true],
  ["VIE", "Vienna", "Austria", 48.1103, 16.5697, true],
  ["BRU", "Brussels", "Belgium", 50.9014, 4.4844, true],
  ["CPH", "Copenhagen", "Denmark", 55.6180, 12.6508, true],
  ["ARN", "Stockholm Arlanda", "Sweden", 59.6519, 17.9186, true],
  ["HEL", "Helsinki-Vantaa", "Finland", 60.3172, 24.9633, true],
  ["DUB", "Dublin", "Ireland", 53.4264, -6.2499, true],
  ["WAW", "Warsaw Chopin", "Poland", 52.1657, 20.9671, true],
  ["PRG", "Prague", "Czechia", 50.1008, 14.2600, true],
  ["BUD", "Budapest", "Hungary", 47.4369, 19.2556, true],
  ["ZRH", "Zurich", "Switzerland", 47.4582, 8.5555, true],
  ["GVA", "Geneva", "Switzerland", 46.2381, 6.1090, true],
  ["OSL", "Oslo Gardermoen", "Norway", 60.1976, 11.1004, true],
  ["PTP", "Pointe-à-Pitre (Guadeloupe)", "France (outermost region)", 16.2653, -61.5318, true],
  ["FDF", "Fort-de-France (Martinique)", "France (outermost region)", 14.5910, -60.9956, true],
  ["RUN", "Saint-Denis (La Réunion)", "France (outermost region)", -20.8871, 55.5103, true],
  ["LHR", "London Heathrow", "United Kingdom", 51.4700, -0.4543, false],
  ["LGW", "London Gatwick", "United Kingdom", 51.1537, -0.1821, false],
  ["IST", "Istanbul", "Türkiye", 41.2753, 28.7519, false],
  ["RAK", "Marrakesh Menara", "Morocco", 31.6069, -8.0363, false],
  ["CMN", "Casablanca Mohammed V", "Morocco", 33.3675, -7.5899, false],
  ["ALG", "Algiers Houari Boumediene", "Algeria", 36.6910, 3.2154, false],
  ["TUN", "Tunis-Carthage", "Tunisia", 36.8510, 10.2272, false],
  ["DSS", "Dakar Blaise Diagne", "Senegal", 14.6700, -17.0733, false],
  ["TLV", "Tel Aviv Ben Gurion", "Israel", 32.0114, 34.8867, false],
  ["DXB", "Dubai", "United Arab Emirates", 25.2532, 55.3657, false],
  ["JFK", "New York JFK", "United States", 40.6413, -73.7781, false],
  ["YUL", "Montréal-Trudeau", "Canada", 45.4706, -73.7408, false],
].map(([code, name, country, lat, lon, eu261]) => ({ code, name, country, lat, lon, eu261 }));

export const AIRPORT_CODES = AIRPORTS.map((a) => a.code);

// Causes a passenger may report, and whether airlines can usually invoke
// "extraordinary circumstances" (EU 261 article 5(3), recital 14, CJEU case law).
export const CAUSES = {
  technical: { label: "Technical problem with the aircraft", extraordinary: false },
  airline_staff_strike: { label: "Strike by the airline's own staff", extraordinary: false },
  crew_shortage: { label: "Crew shortage or scheduling", extraordinary: false },
  knock_on_delay: { label: "Earlier delay of the same aircraft (knock-on)", extraordinary: false },
  bad_weather: { label: "Bad weather", extraordinary: true },
  air_traffic_control: { label: "Air traffic control restriction or ATC strike", extraordinary: true },
  security: { label: "Security risk or airport security incident", extraordinary: true },
  bird_strike: { label: "Bird strike", extraordinary: true },
  unknown: { label: "Not told / unknown", extraordinary: null },
};

export const FLIGHT_RULES = {
  bands: [
    "Up to 1,500 km: €250",
    "Over 1,500 km within the EU, and 1,500–3,500 km otherwise: €400",
    "Over 3,500 km, not within the EU: €600 (the airline may halve it to €300 when you arrive 3 to 4 hours late)",
  ],
  delay: "Arriving 3 hours or more late at the final destination gives the same compensation as a cancellation (CJEU, Sturgeon, C-402/07).",
  cancellation: "Compensation is owed unless the airline told you at least 14 days before departure, or offered a close re-routing (article 5(1)(c)).",
  deniedBoarding: "Being refused boarding against your will (overbooking) gives compensation (article 4).",
  scope: "Applies to flights departing from an airport in the EU, EEA or Switzerland (any airline), and to flights arriving there from outside if the airline is licensed in the EU (article 3).",
  extraordinary: "No compensation when the airline proves extraordinary circumstances: bad weather, air traffic control, security risks, bird strikes. A technical problem or a strike by the airline's own staff usually does not count.",
  care: "Whatever the cause, during long waits the airline owes meals, drinks and, if overnight, a hotel (article 9).",
  deadline: "The deadline is set by national law: 5 years in France, 3 years in Germany, 6 years in the UK, 1 year in Belgium for some claims. Claim as soon as you can.",
};

export const RAIL_SCHEMES = {
  sncf_g30: {
    label: "SNCF TGV INOUI or Intercités (France) — G30 guarantee",
    tiers: [
      { minMinutes: 30, maxMinutes: 119, percent: 25 },
      { minMinutes: 120, maxMinutes: 179, percent: 50 },
      { minMinutes: 180, maxMinutes: null, percent: 75 },
    ],
    deadline: "Claim within 90 days of the journey, online at tout-oui.sncf.com.",
    payment: "Paid as a voucher; a bank transfer can be chosen when the delay is over 60 minutes.",
    source: SOURCES.sncfG30,
    claimUrl: SOURCES.sncfClaim,
  },
  eu_rail: {
    label: "Any other rail operator in the EU — Regulation (EU) 2021/782",
    tiers: [
      { minMinutes: 60, maxMinutes: 119, percent: 25 },
      { minMinutes: 120, maxMinutes: null, percent: 50 },
    ],
    deadline: "The operator must pay within one month of your claim. Most operators ask for claims within 3 months.",
    payment: "Paid in money if you ask; a voucher only if you accept it. Operators may skip payouts under €4.",
    source: SOURCES.euRail,
    claimUrl: SOURCES.euRailGuide,
  },
};
export const RAIL_SCHEME_IDS = Object.keys(RAIL_SCHEMES);

export const NOT_SUPPORTED = [
  "Sending a claim to an airline or rail operator: you send the letter yourself.",
  "Looking up real flight or train status: you enter what happened.",
  "Legal advice, court claims or payment collection.",
  "Bus, ferry and cruise passenger rights.",
  "UK flights not covered by EU 261 (UK261 is a separate law).",
];
