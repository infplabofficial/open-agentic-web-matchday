// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site, the bridge loads it in a hidden frame on this site's origin, which has
// no page. Only the names in the manifest's "actions.agentTools" reach a partner's agents.
//
// It reads the courts and their prices from the same data module the page uses, on a
// fresh store as a fresh page would have, and fetches the page's HTML for its facts. The
// hold is in hold-window.js, because a hold changes something.
import { HoldWindow } from "./hold-window.js";
import { PitchStore } from "../js/pitch-data.js";
// Parsing a page needs the runtime's Trusted Types policy where the site turns them on.
import { trustedHtml } from "../runtime/trusted-types.js";

/**
 * Shares this site's reads, and its hold, with the partner sites that call its network.
 *
 * A partner's agent calls them from the partner's page. Each read runs here, in a hidden
 * frame on this site's origin, with this site's own code. The hold runs in a window on
 * this site, where the visitor checks it. Nothing here can see the page or what one
 * visitor did on it.
 */
class BridgeActions {
  /**
   * The sites allowed to make the hold, as exact origins with the port.
   */
  static CALLERS = [
    "https://matchday-haesol.pages.dev",
  ];

  /**
   * Every site on the web, for the reads. Both reads return only what this site's public
   * page already shows, such as prices, free times and the venue's address, which the
   * site owner confirmed. The hold never uses this list.
   */
  static EVERY_SITE = ["*"];

  /**
   * The site's page, for facts that only its HTML holds.
   */
  static PAGE = new URL("../index.html", import.meta.url).href;

  /**
   * Register the shared reads and the hold with the bridge's registry.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.stateAction());
    actions.register(BridgeActions.quoteAction());
    actions.register(HoldWindow.definition());
  }

  /**
   * Describe the shared read of the courts, the prices and the free times.
   *
   * :return: The action definition.
   */
  static stateAction() {
    return {
      name: "get_pitch_state",
      description: "Read the courts with their hourly rates and capacity, the booking rules, today and the last bookable date, every court's free start times for the coming 14 days with dates and weekdays, and page facts such as the address, the phone number and the Haesol FC link. Changes nothing. Call it before answering about courts, prices or free times.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.readState,
    };
  }

  /**
   * Read the data from a fresh store, and the facts from the page's HTML.
   *
   * :return: A promise of the state and the page's facts.
   */
  static async readState() {
    const page = await BridgeActions.readPage(BridgeActions.PAGE);
    const store = new PitchStore();
    const read = (selector) => {
      const element = page.querySelector(selector);
      return element ? element.textContent.trim() : "";
    };
    const link = page.querySelector("#matchday-link");
    return Object.assign(store.state(), {
      pageFacts: {
        address: read("#page-address"),
        phone: read("#page-phone"),
        email: read("#page-email"),
        matchdayLink: link ? link.getAttribute("href") : "",
        matchdayName: "Haesol FC",
        cannot: [
          "take payment; the fee is paid at the court",
          "rent equipment, bibs or a referee",
          "change a hold into a booking; a hold expires by itself",
          "book past 28 days ahead",
          "arrange a league or a season",
        ],
      },
    });
  }

  /**
   * Describe the shared read that prices a booking. Its input and description are the
   * page's own, so the network's instructions fit both.
   *
   * :return: The action definition.
   */
  static quoteAction() {
    return {
      name: "quote_booking",
      description: "Price one booking for a court and say whether it is free: the hourly rate, each surcharge line and the total in KRW. Changes nothing. Call it before you offer a price, and again in the turn of a hold, because the total it returns is what the hold must be given.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["pitchId", "date", "startTime", "hours", "players"],
        properties: {
          pitchId: {
            type: "string",
            enum: PitchStore.pitchIds(),
            description: "The court's id from website_get_pitch_state.",
          },
          date: {
            type: "string",
            format: "date",
            description: "The booking's date as YYYY-MM-DD, worked out from today in website_get_pitch_state.",
          },
          startTime: {
            type: "string",
            description: "The start as HH:MM on the hour, such as 10:00, between 08:00 and 21:00.",
          },
          hours: {
            type: "integer",
            minimum: 1,
            maximum: 3,
            description: "How many hours, from the visitor.",
          },
          players: {
            type: "integer",
            minimum: 1,
            maximum: 50,
            description: "How many players are coming, from the visitor. The court's capacity limits it.",
          },
        },
      },
      execute: BridgeActions.quote,
    };
  }

  /**
   * Price a booking with a fresh store and the site's own rules.
   *
   * :param args: The validated arguments.
   * :return: The quote, or the refusal.
   */
  static quote(args) {
    return new PitchStore().quote(args);
  }

  /**
   * Fetch one of the site's pages and parse it, so its facts can be read as on the page.
   *
   * :param url: The page's address.
   * :return: A promise of the parsed document, with links resolved against the page.
   * :raises Error: When there is no DOMParser, or the page cannot be read.
   */
  static async readPage(url) {
    // Check first: Node has fetch but no DOMParser, so a test never sends a real request.
    if (typeof DOMParser === "undefined") {
      throw new Error("Reading the site's page needs a browser.");
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`The site's page answered ${response.status}.`);
    }
    const page = new DOMParser().parseFromString(trustedHtml(await response.text()), "text/html");
    // A parsed page resolves links against this frame's address. A base element makes
    // them resolve against the page's own address, as they do on the page.
    const base = page.createElement("base");
    base.href = url;
    page.head.prepend(base);
    return page;
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
