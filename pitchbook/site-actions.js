// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method of the page object that js/app.js keeps in App.page, so the
// assistant and the page's own buttons and forms follow one set of rules.
import { App } from "./js/app.js";
import { PitchStore } from "./js/pitch-data.js";

/**
 * Describes the court booking page's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.availabilityAction());
    actions.register(SiteActions.quoteAction());
    actions.register(SiteActions.holdAction());
  }

  /**
   * Describe the read action that returns the courts, the prices and the free starts.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_pitch_state",
      description: "Read the courts with their hourly rates and capacity, the booking rules, today and the last bookable date, every court's free start times for the coming 14 days with dates and weekdays, the live holds, and page facts such as the address, the phone number and the Haesol FC link. Changes nothing. Call it before answering about courts, prices or free times, and again in each turn that needs them: the visitor can also book on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  /**
   * Return a fresh copy of the page state.
   *
   * :return: The page state as plain JSON data.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * Describe the read that lists free start times for one court.
   *
   * :return: The action definition.
   */
  static availabilityAction() {
    return {
      name: "list_availability",
      description: "List one court's free start times for the coming days, with each day's hourly rate. Changes nothing. Use it when the visitor asks which times are free; the state read already covers 14 days.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {
          pitchId: {
            type: "string",
            enum: PitchStore.pitchIds(),
            description: "The court's id from website_get_pitch_state.",
          },
          days: {
            type: "integer",
            minimum: 1,
            maximum: 28,
            description: "How many days to list, starting today. Default 7.",
          },
        },
        additionalProperties: false,
      },
      execute: SiteActions.listAvailability,
    };
  }

  /**
   * List availability through the page object.
   *
   * :param args: The court and the number of days.
   * :return: The availability, or a refusal.
   */
  static listAvailability(args) {
    return App.page.listAvailability(args || {});
  }

  /**
   * Describe the read that prices a booking.
   *
   * :return: The action definition.
   */
  static quoteAction() {
    return {
      name: "quote_booking",
      description: "Price one booking for a court and say whether it is free: the hourly rate, each surcharge line and the total in KRW. Changes nothing. Call it before you offer a price, and again in the turn of a hold, because the total it returns is what the hold must be given.",
      effect: "read",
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
      execute: SiteActions.quote,
    };
  }

  /**
   * Price a booking through the page's own operation.
   *
   * :param args: The validated arguments.
   * :return: The quote, or the refusal.
   */
  static quote(args) {
    return App.page.quoteBooking(args);
  }

  /**
   * Describe the irreversible hold on a court.
   *
   * :return: The action definition.
   */
  static holdAction() {
    return {
      name: "hold_booking",
      description: "Hold one court for 30 minutes. Call it only when the visitor asks to hold or book a court. First ask for the visitor's name and phone number. In the turn you call it, first call website_quote_booking and wait for its result: this needs that total, and results from earlier turns are not kept. The browser asks the visitor to confirm. The site refuses a taken court and a total that is not the current total. Takes no payment; the fee is paid at the court. Returns the hold code and what was held.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["pitchId", "date", "startTime", "hours", "players", "expectedTotal", "name", "phone"],
        properties: {
          pitchId: {
            type: "string",
            enum: PitchStore.pitchIds(),
            description: "The court's id from website_get_pitch_state.",
          },
          date: {
            type: "string",
            format: "date",
            description: "The booking's date as YYYY-MM-DD.",
          },
          startTime: {
            type: "string",
            description: "The start as HH:MM on the hour, from website_quote_booking.",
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
            description: "How many players are coming, from the visitor.",
          },
          expectedTotal: {
            type: "integer",
            minimum: 0,
            maximum: 1000000,
            description: "The total in KRW this turn's website_quote_booking returned, which the visitor agreed to.",
          },
          name: {
            type: "string",
            maxLength: 40,
            description: "The name for the hold, from the visitor.",
          },
          phone: {
            type: "string",
            maxLength: 20,
            description: "The phone number for the hold, from the visitor.",
          },
        },
      },
      execute: SiteActions.hold,
    };
  }

  /**
   * Hold a court through the page's own operation.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The receipt, or {ok: false, reason} when the site refuses.
   */
  static hold(args) {
    return App.page.holdBooking(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
