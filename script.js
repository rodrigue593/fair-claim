// Fair Claim page logic. One page object, App.page, is shared by the page's own forms
// and by the assistant's actions, so both follow the same rules.
import {
  AIRPORTS, AIRPORT_CODES, CAUSES, FLIGHT_RULES, RAIL_SCHEMES, RAIL_SCHEME_IDS,
  NOT_SUPPORTED, SOURCES,
} from "./rules.js";

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance in km between two airports (haversine). */
export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h)));
}

function euro(n) {
  return `€${n.toFixed(2).replace(/\.00$/, "")}`;
}

function formatDate(d) {
  const iso = d.toISOString().slice(0, 10);
  const long = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return { iso, long };
}

export class FairClaimPage {
  constructor(doc) {
    this.doc = doc;
    this.version = 0;
    this.lastResult = null;
    this.letter = "";
  }

  airport(code) {
    return AIRPORTS.find((a) => a.code === code) || null;
  }

  /** Plain JSON copy of everything the page knows and shows. */
  getState() {
    return {
      today: formatDate(new Date()),
      airports: AIRPORTS.map((a) => ({ code: a.code, name: a.name, country: a.country, eu261Departure: a.eu261 })),
      flightCauses: Object.fromEntries(Object.entries(CAUSES).map(([k, v]) => [k, v.label])),
      flightRules: { ...FLIGHT_RULES, bands: [...FLIGHT_RULES.bands] },
      railSchemes: Object.fromEntries(RAIL_SCHEME_IDS.map((id) => {
        const s = RAIL_SCHEMES[id];
        return [id, {
          label: s.label,
          compensation: s.tiers.map((t) => `${t.minMinutes}${t.maxMinutes ? `–${t.maxMinutes}` : "+"} min late: ${t.percent}% of the ticket price`),
          deadline: s.deadline, payment: s.payment, source: s.source, claimUrl: s.claimUrl,
        }];
      })),
      notSupported: [...NOT_SUPPORTED],
      sources: { ...SOURCES },
      latestResult: this.lastResult ? JSON.parse(JSON.stringify(this.lastResult)) : null,
      letterDraft: this.letter,
      version: this.version,
    };
  }

  /**
   * Work out EU 261 compensation. Changes nothing.
   * args: from, to (IATA codes), disruption ("delay" | "cancellation" | "denied_boarding"),
   * arrivalDelayMinutes, noticeDays, cause, euCarrier (boolean), ticketPrice (optional).
   */
  checkFlight(args) {
    const from = this.airport(args.from);
    const to = this.airport(args.to);
    if (!from) return { ok: false, reason: `Unknown departure airport "${args.from}".`, field: "from" };
    if (!to) return { ok: false, reason: `Unknown arrival airport "${args.to}".`, field: "to" };
    if (from.code === to.code) return { ok: false, reason: "Departure and arrival airports must differ.", field: "to" };
    const kinds = ["delay", "cancellation", "denied_boarding"];
    if (!kinds.includes(args.disruption)) return { ok: false, reason: "Choose delay, cancellation or denied boarding.", field: "disruption" };
    if (args.disruption === "delay" && !(Number.isFinite(args.arrivalDelayMinutes) && args.arrivalDelayMinutes >= 0)) {
      return { ok: false, reason: "Give how many minutes late you arrived at your final destination.", field: "arrivalDelayMinutes" };
    }
    if (args.disruption === "cancellation" && !(Number.isFinite(args.noticeDays) && args.noticeDays >= 0)) {
      return { ok: false, reason: "Give how many days before departure the airline told you about the cancellation.", field: "noticeDays" };
    }
    const cause = args.cause && CAUSES[args.cause] ? args.cause : "unknown";
    const distance = distanceKm(from, to);
    const intraEU = from.eu261 && to.eu261;
    const covered = from.eu261 || (to.eu261 && args.euCarrier === true);
    const reasons = [];
    const result = {
      ok: true, kind: "flight", route: `${from.code} → ${to.code}`,
      fromName: from.name, toName: to.name, distanceKm: distance,
      disruption: args.disruption, cause: CAUSES[cause].label,
      eligible: false, amountEUR: 0, amount: "€0", reasons, nextSteps: [],
      sources: [SOURCES.eu261, SOURCES.eu261Guide],
    };
    if (!covered) {
      reasons.push(to.eu261
        ? "EU 261 covers flights into the EU from outside only when the airline is licensed in the EU. You said it is not, or did not say."
        : "EU 261 does not cover this route: it neither departs from the EU, EEA or Switzerland nor arrives there.");
      if (from.country === "United Kingdom" || to.country === "United Kingdom") {
        reasons.push("UK flights may be covered by UK261, a separate law this site does not check.");
      }
      return this.remember(result);
    }
    reasons.push(from.eu261 ? `Covered: departs from ${from.country}.` : "Covered: arrives in the EU on an EU airline.");
    let full;
    if (distance <= 1500) full = 250;
    else if (intraEU || distance <= 3500) full = 400;
    else full = 600;
    reasons.push(`Distance ${distance} km${intraEU && distance > 1500 ? " within the EU" : ""}: band ${euro(full)}.`);

    let amount = 0;
    if (args.disruption === "delay") {
      const m = args.arrivalDelayMinutes;
      if (m < 180) {
        reasons.push(`Arrived ${m} minutes late: under 3 hours, so no compensation (meals and drinks may still be owed).`);
      } else {
        amount = full;
        if (full === 600 && m < 240) {
          amount = 300;
          reasons.push("Arrived 3 to 4 hours late on a flight over 3,500 km: the airline may halve it to €300.");
        } else {
          reasons.push(`Arrived ${Math.floor(m / 60)} h ${m % 60} min late: 3 hours or more.`);
        }
      }
    } else if (args.disruption === "cancellation") {
      if (args.noticeDays >= 14) {
        reasons.push(`Told ${args.noticeDays} days before: 14 days or more, so no compensation. A refund or re-routing is still owed.`);
      } else {
        amount = full;
        reasons.push(`Told ${args.noticeDays} days before: under 14 days. The airline may still avoid paying if it offered a close re-routing.`);
      }
    } else {
      amount = full;
      reasons.push("Denied boarding against your will.");
    }

    const extraordinary = CAUSES[cause].extraordinary;
    if (amount > 0 && extraordinary === true) {
      reasons.push(`${CAUSES[cause].label} usually counts as an extraordinary circumstance, so the airline can refuse to pay. Ask it to prove it.`);
      result.eligible = false;
      result.likelyRefused = true;
      result.amountIfNotExtraordinary = euro(amount);
      amount = 0;
    } else if (amount > 0) {
      result.eligible = true;
      if (extraordinary === null) reasons.push("Cause unknown: ask the airline for it in writing. Bad weather or air traffic control would cancel the claim.");
    }
    result.amountEUR = amount;
    result.amount = euro(amount);
    result.nextSteps = result.eligible
      ? ["Claim directly from the airline (free). Avoid claim companies that keep 25–35%.",
         "Keep your boarding pass, booking confirmation and any delay notice.",
         FLIGHT_RULES.deadline]
      : [FLIGHT_RULES.care];
    return this.remember(result);
  }

  /** Work out rail delay compensation. Changes nothing. args: scheme, ticketPrice, delayMinutes. */
  checkRail(args) {
    const scheme = RAIL_SCHEMES[args.scheme];
    if (!scheme) return { ok: false, reason: `Unknown rail scheme "${args.scheme}".`, field: "scheme" };
    if (!(Number.isFinite(args.ticketPrice) && args.ticketPrice > 0)) {
      return { ok: false, reason: "Give the ticket price in euros, more than 0.", field: "ticketPrice" };
    }
    if (!(Number.isFinite(args.delayMinutes) && args.delayMinutes >= 0)) {
      return { ok: false, reason: "Give how many minutes late the train arrived at your destination.", field: "delayMinutes" };
    }
    const tier = scheme.tiers.find((t) => args.delayMinutes >= t.minMinutes && (t.maxMinutes === null || args.delayMinutes <= t.maxMinutes));
    const percent = tier ? tier.percent : 0;
    const amount = Math.round(args.ticketPrice * percent) / 100;
    const reasons = [tier
      ? `${args.delayMinutes} minutes late: ${percent}% of the ${euro(args.ticketPrice)} ticket.`
      : `${args.delayMinutes} minutes late: under the ${scheme.tiers[0].minMinutes}-minute threshold, so no compensation.`];
    if (args.scheme === "eu_rail" && amount > 0 && amount < 4) reasons.push("Under €4: the operator may refuse to pay this small amount.");
    return this.remember({
      ok: true, kind: "rail", scheme: scheme.label, ticketPrice: euro(args.ticketPrice),
      delayMinutes: args.delayMinutes, percent, eligible: amount > 0, amountEUR: amount,
      amount: euro(amount), reasons,
      nextSteps: amount > 0 ? [scheme.deadline, scheme.payment, `Claim here: ${scheme.claimUrl}`] : [],
      sources: [scheme.source],
    });
  }

  remember(result) {
    this.lastResult = result;
    return result;
  }

  /** Show a result in the page's result panel. */
  showResult(result) {
    this.lastResult = result;
    this.version += 1;
    this.renderResult();
    return this.getState();
  }

  /**
   * Fill the letter panel with a claim letter. The visitor edits, copies and sends it
   * themselves. args: kind, plus flight or rail facts and optional travel details.
   */
  draftLetter(args) {
    const check = args.kind === "flight" ? this.checkFlight(args) : args.kind === "rail" ? this.checkRail(args) : { ok: false, reason: "Choose flight or rail.", field: "kind" };
    if (!check.ok) return check;
    if (!check.eligible) {
      return { ok: false, reason: `No compensation is due on these facts, so there is no claim letter to write. ${check.reasons.join(" ")}`, field: "kind" };
    }
    const name = (args.passengerName || "").trim() || "[Your full name]";
    const date = (args.travelDate || "").trim() || "[Date of travel]";
    const ref = (args.bookingReference || "").trim() || "[Booking reference]";
    const number = (args.serviceNumber || "").trim() || (args.kind === "flight" ? "[Flight number]" : "[Train number]");
    let body;
    if (args.kind === "flight") {
      const what = { delay: `arrived ${Math.floor(args.arrivalDelayMinutes / 60)} h ${args.arrivalDelayMinutes % 60} min late at the final destination`, cancellation: `was cancelled, and I was informed only ${args.noticeDays} days before departure`, denied_boarding: "— I was denied boarding against my will" }[args.disruption];
      body = `Subject: Compensation claim under Regulation (EC) No 261/2004 — flight ${number}, ${date}

Dear Sir or Madam,

I was a passenger on flight ${number} from ${check.fromName} (${args.from}) to ${check.toName} (${args.to}) on ${date}, booking reference ${ref}. The flight ${what}.

Under articles 5, 7 (and 4 for denied boarding) of Regulation (EC) No 261/2004, as interpreted by the Court of Justice of the EU (Sturgeon, C-402/07 and C-432/07), I am entitled to compensation of ${check.amount} for a flight of ${check.distanceKm} km.

If you consider that extraordinary circumstances apply, please give me the precise cause and the evidence, as the burden of proof rests with the carrier.

Please pay ${check.amount} to the bank account below within 30 days:
IBAN: [Your IBAN]

Yours faithfully,
${name}
[Email address]

Enclosed: booking confirmation, boarding pass.`;
    } else {
      body = `Subject: Delay compensation claim — train ${number}, ${date}

Dear Sir or Madam,

I travelled on train ${number} on ${date}, booking reference ${ref}. The train arrived ${args.delayMinutes} minutes late at my destination.

Under ${args.scheme === "sncf_g30" ? "the SNCF G30 guarantee" : "article 19 of Regulation (EU) 2021/782"}, I am entitled to ${check.percent}% of my ${check.ticketPrice} ticket, that is ${check.amount}. I would like it paid by bank transfer.

IBAN: [Your IBAN]

Yours faithfully,
${name}
[Email address]

Enclosed: ticket.`;
    }
    this.letter = body;
    this.lastResult = check;
    this.version += 1;
    this.renderResult();
    this.renderLetter();
    return { ok: true, amount: check.amount, letterShownOnPage: true, letter: body, version: this.version };
  }

  /** Empty the letter panel. */
  clearLetter() {
    this.letter = "";
    this.version += 1;
    this.renderLetter();
    return { ok: true, version: this.version };
  }

  renderResult() {
    const panel = this.doc.getElementById ? this.doc.getElementById("result") : null;
    if (!panel) return;
    const r = this.lastResult;
    if (!r) { panel.textContent = ""; return; }
    const title = r.eligible ? `You are likely owed ${r.amount}` : r.likelyRefused ? `Probably refused (would be ${r.amountIfNotExtraordinary})` : "No compensation due on these facts";
    const items = [...r.reasons, ...r.nextSteps].map((t) => `<li>${escapeHtml(t)}</li>`).join("");
    panel.innerHTML = `<h3 class="${r.eligible ? "yes" : "no"}">${escapeHtml(title)}</h3><ul>${items}</ul>`;
  }

  renderLetter() {
    if (!this.doc.getElementById) return;
    const area = this.doc.getElementById("letter");
    if (area) area.value = this.letter;
    const wrap = this.doc.getElementById("letter-panel");
    if (wrap) wrap.hidden = !this.letter;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export class App {
  static page = null;

  static init(doc) {
    App.page = new FairClaimPage(doc);
    if (!doc.getElementById) return App.page;
    App.fillSelects(doc);
    App.wireForms(doc);
    return App.page;
  }

  static fillSelects(doc) {
    for (const id of ["f-from", "f-to"]) {
      const sel = doc.getElementById(id);
      if (!sel || !doc.createElement) continue;
      for (const a of AIRPORTS) {
        const o = doc.createElement("option");
        o.value = a.code;
        o.textContent = `${a.code} — ${a.name}`;
        sel.append(o);
      }
    }
    const cause = doc.getElementById("f-cause");
    if (cause && doc.createElement) {
      for (const [k, v] of Object.entries(CAUSES)) {
        const o = doc.createElement("option");
        o.value = k; o.textContent = v.label; cause.append(o);
      }
    }
  }

  static flightArgs(doc) {
    const v = (id) => doc.getElementById(id).value;
    return {
      kind: "flight", from: v("f-from"), to: v("f-to"), disruption: v("f-disruption"),
      arrivalDelayMinutes: Number(v("f-delay-h") || 0) * 60 + Number(v("f-delay-m") || 0),
      noticeDays: Number(v("f-notice") || 0), cause: v("f-cause"),
      euCarrier: doc.getElementById("f-eu-carrier").checked,
      serviceNumber: v("f-number"), travelDate: v("f-date"),
    };
  }

  static railArgs(doc) {
    const v = (id) => doc.getElementById(id).value;
    return {
      kind: "rail", scheme: v("r-scheme"), ticketPrice: Number(v("r-price")),
      delayMinutes: Number(v("r-delay")), serviceNumber: v("r-number"), travelDate: v("r-date"),
    };
  }

  static wireForms(doc) {
    const flight = doc.getElementById("flight-form");
    const rail = doc.getElementById("rail-form");
    const show = (r) => {
      if (!r.ok) { doc.getElementById("result").textContent = r.reason; return; }
      App.page.showResult(r);
    };
    flight?.addEventListener("submit", (e) => { e.preventDefault(); show(App.page.checkFlight(App.flightArgs(doc))); });
    rail?.addEventListener("submit", (e) => { e.preventDefault(); show(App.page.checkRail(App.railArgs(doc))); });
    doc.getElementById("f-letter")?.addEventListener("click", () => { const r = App.page.draftLetter(App.flightArgs(doc)); if (!r.ok) doc.getElementById("result").textContent = r.reason; });
    doc.getElementById("r-letter")?.addEventListener("click", () => { const r = App.page.draftLetter(App.railArgs(doc)); if (!r.ok) doc.getElementById("result").textContent = r.reason; });
    doc.getElementById("letter-copy")?.addEventListener("click", () => navigator.clipboard?.writeText(App.page.letter));
    doc.getElementById("letter-clear")?.addEventListener("click", () => App.page.clearLetter());
  }
}

App.init(typeof document !== "undefined" ? document : {});
