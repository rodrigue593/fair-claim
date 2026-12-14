// Registers Fair Claim's operations with the agent runtime. Each action wraps the page
// object's own method, so the assistant and the page's forms share one set of rules.
import { App } from "./script.js";
import { AIRPORT_CODES, RAIL_SCHEME_IDS, CAUSES } from "./rules.js";

export const FLIGHT_PROPS = {
  from: { type: "string", enum: AIRPORT_CODES, description: "Departure airport IATA code, from the visitor." },
  to: { type: "string", enum: AIRPORT_CODES, description: "Final destination airport IATA code, from the visitor." },
  disruption: { type: "string", enum: ["delay", "cancellation", "denied_boarding"], description: "What happened." },
  arrivalDelayMinutes: { type: "integer", minimum: 0, maximum: 10000, description: "For a delay: minutes late at the final destination." },
  noticeDays: { type: "integer", minimum: 0, maximum: 365, description: "For a cancellation: days before departure the airline told the visitor." },
  cause: { type: "string", enum: Object.keys(CAUSES), description: "Cause the airline gave; 'unknown' if not told." },
  euCarrier: { type: "boolean", description: "True if the airline is licensed in the EU. Ask only for flights from outside the EU into it." },
};

export const RAIL_PROPS = {
  scheme: { type: "string", enum: RAIL_SCHEME_IDS, description: "sncf_g30 for SNCF TGV INOUI or Intercités, eu_rail for any other EU operator." },
  ticketPrice: { type: "number", minimum: 0, maximum: 5000, description: "Ticket price in euros, from the visitor." },
  delayMinutes: { type: "integer", minimum: 0, maximum: 10000, description: "Minutes late at the visitor's destination." },
};

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.checkFlightAction());
    actions.register(SiteActions.checkRailAction());
    actions.register(SiteActions.draftLetterAction());
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description: "Read the rules this site applies (EU 261 flight bands, rail schemes, deadlines, sources), the airport list, what the site cannot do, today's date, and the latest result and letter draft shown on the page. Call it before answering a question about the rules, and again in each turn that needs the page's current result or letter.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static checkFlightAction() {
    return {
      name: "check_flight_claim",
      description: "Work out EU 261 compensation for one flight, with the reasoning, next steps and sources. Changes nothing on the page. Ask the visitor first for the airports, what happened, and the delay at arrival or the days of notice. Returns ok false with a reason when a detail is missing.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, required: ["from", "to", "disruption"], properties: { ...FLIGHT_PROPS } },
      execute: (args) => App.page.checkFlight(args),
    };
  }

  static checkRailAction() {
    return {
      name: "check_rail_claim",
      description: "Work out train delay compensation (SNCF G30 or EU 2021/782) from the ticket price and the delay, with next steps and the claim link. Changes nothing on the page. Ask the visitor first for the operator, price and delay.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, required: ["scheme", "ticketPrice", "delayMinutes"], properties: { ...RAIL_PROPS } },
      execute: (args) => App.page.checkRail(args),
    };
  }

  static draftLetterAction() {
    return {
      name: "draft_claim_letter",
      description: "Call it only when the visitor asks for a claim letter. Puts the result and an editable claim letter on the page, replacing any earlier draft; the visitor sends it themselves. Give the same facts as the check, kind 'flight' or 'rail', and any travel details the visitor gave. Unknown details stay as [brackets]. Refuses when no compensation is due.",
      effect: "write",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["kind"],
        properties: {
          kind: { type: "string", enum: ["flight", "rail"], description: "Flight or rail claim." },
          ...FLIGHT_PROPS, ...RAIL_PROPS,
          from: { ...FLIGHT_PROPS.from }, to: { ...FLIGHT_PROPS.to },
          serviceNumber: { type: "string", maxLength: 10, description: "Flight or train number, if the visitor gave it." },
          travelDate: { type: "string", maxLength: 20, description: "Travel date, if given." },
          bookingReference: { type: "string", maxLength: 20, description: "Booking reference, if given." },
          passengerName: { type: "string", maxLength: 80, description: "Passenger name, only if the visitor gave it." },
        },
      },
      execute: (args) => App.page.draftLetter(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
