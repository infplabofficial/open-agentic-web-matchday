// The page object. The page's own buttons and forms and the assistant call these same
// methods, so one set of rules applies to both.
//
// site-actions.js and site.js import this module by the URL index.html loads it from, so
// both share this one page and its store.
import { Dates } from "./dates.js";
import { TeamStore } from "./team-data.js";

export class App {
  /** The one page object, made when this module loads. */
  static page = null;
}

/**
 * The team page: state, operations and the small amount of rendering it needs.
 *
 * Operations refuse bad input by returning {ok: false, reason, field} before changing
 * anything, and keep focus moves and form resets in the event handlers.
 */
export class TeamPage {
  /**
   * Start the page on a fresh store.
   *
   * :param now: The moment to read, for tests.
   */
  constructor(now = new Date()) {
    this.store = new TeamStore(now);
    if (typeof document !== "undefined") {
      this.render();
      this.bind();
    }
  }

  /**
   * Read everything the assistant answers from, plus the facts that only the page's HTML
   * holds, such as the ground's address and the partner's link.
   *
   * :return: The state as plain JSON data.
   */
  getState() {
    return {
      ...this.store.state(),
      pageFacts: this.facts(),
    };
  }

  /**
   * Read the page's own facts, including the partner's link's address.
   *
   * :return: The facts.
   */
  facts() {
    const read = (id) => {
      const element = document.getElementById(id);
      return element ? element.textContent.trim() : "";
    };
    const link = document.getElementById("pitchbook-link");
    return {
      address: read("page-address"),
      phone: read("page-phone"),
      pitchBookLink: link ? link.getAttribute("href") : "",
      pitchBookName: "PitchBook",
      notice: read("page-notice"),
      cannot: [
        "take payment or refunds on this page",
        "change the team's weekly windows",
        "book a pitch that PitchBook owns; PitchBook does that",
        "add a guest after a session's places are full",
        "register a player for a league or a season",
      ],
    };
  }

  /**
   * List the guest slots, optionally on one date.
   *
   * :param args: {date} or {}.
   * :return: The slots, or a refusal when the date is not a date.
   */
  listMercenarySlots(args = {}) {
    if (args.date === undefined || args.date === null || args.date === "") {
      return { ok: true, today: this.store.state().today, slots: this.store.slots() };
    }
    const date = Dates.parse(args.date);
    if (!date) {
      return { ok: false, reason: "Give the date as YYYY-MM-DD.", field: "date" };
    }
    return {
      ok: true,
      today: this.store.state().today,
      slots: this.store.slots().filter((slot) => slot.date === args.date),
    };
  }

  /**
   * Check a guest's request, for the confirmation dialog and the operation.
   *
   * :param args: slotId, playerName, position and expectedFee.
   * :return: The check's result.
   */
  checkJoin(args) {
    return this.store.checkJoin(args);
  }

  /**
   * Put a guest in a slot and show it on the page.
   *
   * :param args: slotId, playerName, position and expectedFee.
   * :return: The receipt, or the refusal.
   */
  joinAsMercenary(args) {
    const block = document.getElementById("join-result");
    if (block) {
      block.textContent = "";
    }
    const result = this.store.joinAsMercenary(args);
    if (result.ok) {
      this.renderSlots();
      this.renderMatches();
      if (block) {
        block.textContent = `${result.playerName} is in the ${result.slot.dateLabel} ${result.slot.startTime} slot. Booking ${result.code}.`;
      }
    }
    return result;
  }

  /**
   * Check a cancellation, for the confirmation dialog and the operation.
   *
   * :param args: code and playerName.
   * :return: The check's result.
   */
  checkCancel(args) {
    return this.store.checkCancel(args);
  }

  /**
   * Take a guest out of a slot and show it on the page.
   *
   * :param args: code and playerName.
   * :return: The receipt, or the refusal.
   */
  cancelMercenary(args) {
    const block = document.getElementById("cancel-result");
    if (block) {
      block.textContent = "";
    }
    const result = this.store.cancelMercenary(args);
    if (result.ok) {
      this.renderSlots();
      if (block) {
        block.textContent = `Booking ${result.code} is cancelled. The place in the ${result.slot.dateLabel} slot is free again.`;
      }
    }
    return result;
  }

  /**
   * Check a friendly match request, for the confirmation dialog and the operation.
   *
   * :param args: date, startTime, hours, pitchId, players, opponentName, quotedTotalKrw.
   * :return: The check's result.
   */
  checkMatch(args) {
    return this.store.checkMatch(args);
  }

  /**
   * Confirm a friendly and show it on the page.
   *
   * :param args: date, startTime, hours, pitchId, players, opponentName, quotedTotalKrw.
   * :return: The receipt, or the refusal.
   */
  confirmMatch(args) {
    const block = document.getElementById("match-result");
    if (block) {
      block.textContent = "";
    }
    const result = this.store.confirmMatch(args);
    if (result.ok) {
      this.renderMatches();
      if (block) {
        block.textContent = `Friendly confirmed: ${result.match.opponent} on ${result.match.dateLabel} at ${result.match.startTime}. Match ${result.code}.`;
      }
    }
    return result;
  }

  /**
   * Paint the page from the store.
   */
  render() {
    const state = this.store.state();
    const name = document.getElementById("team-name");
    if (name) {
      name.textContent = state.team.name;
    }
    const next = state.matches[0];
    const nextMatch = document.getElementById("next-match");
    if (nextMatch) {
      nextMatch.textContent = next
        ? `${next.opponent} — ${next.dateLabel}, ${next.startTime} at ${TeamStore.TEAM.homePitch}`
        : "No friendly is booked yet.";
    }
    this.renderWindows();
    this.renderSlots();
    this.renderMatches();
    this.renderSquad();
  }

  /**
   * Paint the team's hours.
   */
  renderWindows() {
    const body = document.getElementById("window-list");
    if (!body) {
      return;
    }
    body.replaceChildren();
    for (const window of this.store.windows().slice(0, 6)) {
      const row = document.createElement("tr");
      for (const text of [window.dateLabel, `${window.startTime}-${window.endTime}`, window.pitchId === "gimhae-indoor" ? "Gimhae Indoor Arena" : "Haesol Court A"]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
      }
      body.append(row);
    }
  }

  /**
   * Paint the guest slots, with a Join button for each.
   */
  renderSlots() {
    const body = document.getElementById("slot-list");
    if (!body) {
      return;
    }
    body.replaceChildren();
    for (const slot of this.store.slots()) {
      const row = document.createElement("tr");
      const when = document.createElement("td");
      when.textContent = `${slot.dateLabel}, ${slot.startTime}-${slot.endTime}`;
      const needs = document.createElement("td");
      needs.textContent = slot.positions.join(" / ");
      const places = document.createElement("td");
      places.textContent = `${slot.placesLeft} of ${slot.places}`;
      const fee = document.createElement("td");
      fee.textContent = slot.fee;
      const action = document.createElement("td");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = slot.placesLeft > 0 ? "Join this slot" : "Full";
      button.disabled = slot.placesLeft < 1;
      button.addEventListener("click", () => this.pickSlot(slot));
      action.append(button);
      row.append(when, needs, places, fee, action);
      body.append(row);
    }
  }

  /**
   * Put a slot in the guest form, so the visitor fills in the rest.
   *
   * :param slot: The slot the visitor chose.
   */
  pickSlot(slot) {
    const select = document.getElementById("join-slot");
    if (select) {
      select.value = slot.slotId;
    }
    const fee = document.getElementById("join-fee");
    if (fee) {
      fee.value = String(slot.feeKrw);
    }
    const name = document.getElementById("join-name");
    if (name) {
      name.focus();
    }
  }

  /**
   * Paint the confirmed friendlies.
   */
  renderMatches() {
    const body = document.getElementById("match-list");
    if (!body) {
      return;
    }
    body.replaceChildren();
    for (const match of this.store.matchList()) {
      const row = document.createElement("tr");
      for (const text of [match.dateLabel, match.startTime, match.opponent, String(match.players), match.code]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
      }
      body.append(row);
    }
  }

  /**
   * Paint the squad.
   */
  renderSquad() {
    const body = document.getElementById("squad-list");
    if (!body) {
      return;
    }
    body.replaceChildren();
    for (const player of TeamStore.SQUAD) {
      const row = document.createElement("tr");
      for (const text of [String(player.number), player.name, player.position, player.level]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
      }
      body.append(row);
    }
  }

  /**
   * Fill the guest form's slot list and attach the page's own handlers.
   */
  bind() {
    const select = document.getElementById("join-slot");
    if (select) {
      select.replaceChildren();
      for (const slot of this.store.slots()) {
        const option = document.createElement("option");
        option.value = slot.slotId;
        option.textContent = `${slot.dateLabel}, ${slot.startTime} (${slot.positions.join("/")})`;
        select.append(option);
      }
      const first = this.store.slots()[0];
      if (first) {
        select.value = first.slotId;
        const fee = document.getElementById("join-fee");
        if (fee) {
          fee.value = String(first.feeKrw);
        }
      }
    }
    const joinForm = document.getElementById("join-form");
    if (joinForm) {
      joinForm.addEventListener("submit", (event) => this.submitJoin(event));
    }
    const cancelForm = document.getElementById("cancel-form");
    if (cancelForm) {
      cancelForm.addEventListener("submit", (event) => this.submitCancel(event));
    }
    const matchForm = document.getElementById("match-form");
    if (matchForm) {
      matchForm.addEventListener("submit", (event) => this.submitMatch(event));
    }
  }

  /**
   * Take the guest form's values and run the page's own operation.
   *
   * :param event: The submit event.
   */
  submitJoin(event) {
    event.preventDefault();
    const slotId = document.getElementById("join-slot").value;
    const slot = this.store.slot(slotId);
    const result = this.joinAsMercenary({
      slotId: slotId,
      playerName: document.getElementById("join-name").value,
      position: document.getElementById("join-position").value,
      expectedFee: slot ? slot.feeKrw : Number(document.getElementById("join-fee").value),
    });
    this.showResult("join-result", result);
    if (result.ok) {
      document.getElementById("join-name").value = "";
    }
  }

  /**
   * Take the cancellation form's values and run the page's own operation.
   *
   * :param event: The submit event.
   */
  submitCancel(event) {
    event.preventDefault();
    const result = this.cancelMercenary({
      code: document.getElementById("cancel-code").value,
      playerName: document.getElementById("cancel-name").value,
    });
    this.showResult("cancel-result", result);
  }

  /**
   * Take the match form's values and run the page's own operation.
   *
   * :param event: The submit event.
   */
  submitMatch(event) {
    event.preventDefault();
    const date = document.getElementById("match-date").value;
    const parsed = Dates.parse(date);
    const window = parsed ? this.store.windowOn(parsed) : null;
    const result = this.confirmMatch({
      date: date,
      startTime: window ? window.startTime : "08:00",
      hours: Number(document.getElementById("match-hours").value),
      pitchId: window ? window.pitchId : TeamStore.TEAM.homePitchId,
      players: Number(document.getElementById("match-players").value),
      opponentName: document.getElementById("match-opponent").value,
      quotedTotalKrw: Number(document.getElementById("match-quote").value),
    });
    this.showResult("match-result", result);
  }

  /**
   * Show a refusal in the page's own words next to the form.
   *
   * :param id: The result block's id.
   * :param result: What the operation returned.
   */
  showResult(id, result) {
    const block = document.getElementById(id);
    if (block && !result.ok) {
      block.textContent = result.reason;
    }
  }
}

App.page = new TeamPage();
