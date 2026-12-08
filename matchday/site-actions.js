// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method of the page object that js/app.js keeps in App.page, so the
// assistant and the page's own buttons and forms follow one set of rules.
import { App } from "./js/app.js";
import { TeamStore } from "./js/team-data.js";

/**
 * Describes the team page's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.listSlotsAction());
    actions.register(SiteActions.joinAction());
    actions.register(SiteActions.cancelAction());
    actions.register(SiteActions.matchAction());
  }

  /**
   * Describe the read action that returns the team, the hours, the slots and the matches.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_team_state",
      description: "Read the team, the squad, the team's hours for the coming weeks with dates and weekdays, today and the last bookable date, every guest slot with its positions, places left and fee, the confirmed friendlies, and page facts such as the ground's address, the phone number and the PitchBook link. Changes nothing. Call it before answering about hours, slots, fees or matches, and again in each turn that needs them: the visitor can also use the page.",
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
   * Describe the read that lists the guest slots on one date.
   *
   * :return: The action definition.
   */
  static listSlotsAction() {
    return {
      name: "list_mercenary_slots",
      description: "List the guest slots on one date, each with its positions, places left and fee. Changes nothing. Use it when the visitor names a day; website_get_team_state already lists every slot.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {
          date: {
            type: "string",
            format: "date",
            description: "The day to list, as YYYY-MM-DD, worked out from today in website_get_team_state.",
          },
        },
        additionalProperties: false,
      },
      execute: SiteActions.listSlots,
    };
  }

  /**
   * List the slots through the page object.
   *
   * :param args: The date, or nothing.
   * :return: The slots, or a refusal.
   */
  static listSlots(args) {
    return App.page.listMercenarySlots(args || {});
  }

  /**
   * Describe the irreversible guest sign-up.
   *
   * :return: The action definition.
   */
  static joinAction() {
    return {
      name: "confirm_mercenary",
      description: "Put one guest player in a slot. Call it only when the visitor asks. First ask for the player's name and position, and tell them the fee. In the turn you call it, first call website_get_team_state and wait for its result: this needs the slot's fee, and results from earlier turns are not kept. The browser asks the visitor to confirm. The site refuses a full slot, a position the slot does not need, a guest already in it, and a fee that is not the slot's current fee. Takes no payment. Returns the booking code and the slot.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slotId", "playerName", "position", "expectedFee"],
        properties: {
          slotId: {
            type: "string",
            description: "The slot's id from website_get_team_state, such as sat-2026-12-12.",
          },
          playerName: {
            type: "string",
            maxLength: 40,
            description: "The guest player's name, from the visitor.",
          },
          position: {
            type: "string",
            enum: ["GK", "DF", "MF", "FW"],
            description: "The position the guest plays, from the visitor. It must be one the slot needs.",
          },
          expectedFee: {
            type: "integer",
            minimum: 0,
            maximum: 100000,
            description: "The fee in KRW the visitor agreed to, from this turn's website_get_team_state.",
          },
        },
      },
      execute: SiteActions.join,
    };
  }

  /**
   * Sign a guest up through the page's own operation.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The receipt, or {ok: false, reason} when the site refuses.
   */
  static join(args) {
    return App.page.joinAsMercenary(args);
  }

  /**
   * Describe the irreversible cancellation of a guest booking.
   *
   * :return: The action definition.
   */
  static cancelAction() {
    return {
      name: "cancel_mercenary",
      description: "Cancel one guest booking by its code and the player's name, which frees the place. Call it only when the visitor asks, with the code from their booking. The browser asks the visitor to confirm first. Returns the cancelled booking and the slot, or ok false with the site's reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code", "playerName"],
        properties: {
          code: {
            type: "string",
            maxLength: 12,
            description: "The guest booking code, such as HS-M-001, from the visitor.",
          },
          playerName: {
            type: "string",
            maxLength: 40,
            description: "The player's name on the booking, from the visitor.",
          },
        },
      },
      execute: SiteActions.cancel,
    };
  }

  /**
   * Cancel through the page's own operation.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The receipt, or {ok: false, reason} when the site refuses.
   */
  static cancel(args) {
    return App.page.cancelMercenary(args);
  }

  /**
   * Describe the irreversible confirmation of a friendly match.
   *
   * :return: The action definition.
   */
  static matchAction() {
    return {
      name: "confirm_match",
      description: "Confirm a friendly match in one of the team's own windows. Call it only when the visitor asks for a match. Before it, ask PitchBook (pitchbook_network) for the pitch total for the same date, start and hours, and tell the visitor that total. The browser asks the visitor to confirm. The site refuses a day or time outside the team's windows, another match in the same window, a team sheet outside 10 to 14 players, and a missing or negative quoted total. It records the match; the court is only held once PitchBook's own hold is confirmed, in PitchBook's window. Returns the match code and the match.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "startTime", "hours", "pitchId", "players", "opponentName", "quotedTotalKrw"],
        properties: {
          date: {
            type: "string",
            format: "date",
            description: "Match date as YYYY-MM-DD, one of the team's window dates in website_get_team_state.",
          },
          startTime: {
            type: "string",
            description: "The window's start time as HH:MM, such as 08:00, from website_get_team_state.",
          },
          hours: {
            type: "integer",
            minimum: 1,
            maximum: 4,
            description: "How many hours the team plays, from the visitor. No longer than the window.",
          },
          pitchId: {
            type: "string",
            enum: ["haesol-a", "haesol-b", "gimhae-indoor"],
            description: "The pitch id of the team's window, from website_get_team_state.",
          },
          players: {
            type: "integer",
            minimum: 10,
            maximum: 14,
            description: "Players on the team sheet, from the visitor.",
          },
          opponentName: {
            type: "string",
            maxLength: 60,
            description: "The opponent's team name, from the visitor.",
          },
          quotedTotalKrw: {
            type: "integer",
            minimum: 0,
            maximum: 1000000,
            description: "The pitch total in KRW that PitchBook quoted in this turn, which the visitor agreed to.",
          },
        },
      },
      execute: SiteActions.confirmMatch,
    };
  }

  /**
   * Confirm a friendly through the page's own operation.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The receipt, or {ok: false, reason} when the site refuses.
   */
  static confirmMatch(args) {
    return App.page.confirmMatch(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;

// The slot ids the page offers, for a test that checks the schema against the data.
export const MERCENARY_POSITIONS = TeamStore.MERCENARY_SESSIONS.length ? ["GK", "DF", "MF", "FW"] : [];
