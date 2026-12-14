// The reads Fair Claim shares with other agent sites. They return only public rules and
// calculations, the same as the public page, so every site may call them.
import { FairClaimPage } from "../script.js";
import { FLIGHT_PROPS, RAIL_PROPS } from "../site-actions.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static page() {
    return new FairClaimPage({});
  }

  static registerActions(actions) {
    actions.register({
      name: "get_site_state",
      description: "Read the compensation rules this site applies (EU 261 flight bands, rail schemes, deadlines, sources), the airport list and what the site cannot do. Changes nothing.",
      effect: "read", availability: "bridge", callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => BridgeActions.page().getState(),
    });
    actions.register({
      name: "check_flight_claim",
      description: "Work out EU 261 compensation for one flight, with the reasoning and sources. Changes nothing.",
      effect: "read", availability: "bridge", callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, required: ["from", "to", "disruption"], properties: { ...FLIGHT_PROPS } },
      execute: (args) => BridgeActions.page().checkFlight(args),
    });
    actions.register({
      name: "check_rail_claim",
      description: "Work out train delay compensation (SNCF G30 or EU 2021/782). Changes nothing.",
      effect: "read", availability: "bridge", callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, required: ["scheme", "ticketPrice", "delayMinutes"], properties: { ...RAIL_PROPS } },
      execute: (args) => BridgeActions.page().checkRail(args),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
