// The page object. The page's own buttons and forms and the assistant call these same
// methods, so one set of rules applies to both.
//
// site-actions.js, site.js and bridge/bridge-actions.js import this module (or the data
// module it uses) so the page and the bridge share the same rules.
import { Dates } from "./dates.js";
import { PitchStore } from "./pitch-data.js";

export class App {
  /** The one page object, made when this module loads. */
  static page = null;
}

/**
 * The court booking page: state, operations and the small amount of rendering it needs.
 */
export class PitchPage {
  /**
   * Start the page on a fresh store.
   *
   * :param now: The moment to read, for tests.
   */
  constructor(now = new Date()) {
    this.store = new PitchStore(now);
    this.lastQuote = null;
    if (typeof document !== "undefined") {
      this.render();
      this.bind();
    }
  }

  /**
   * Read everything the assistant answers from, plus the facts that only the page's HTML
   * holds, such as the address and the link to MatchDay.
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
    const link = document.getElementById("matchday-link");
    return {
      address: read("page-address"),
      phone: read("page-phone"),
      email: read("page-email"),
      matchdayLink: link ? link.getAttribute("href") : "",
      matchdayName: "Haesol FC",
      notice: read("page-notice"),
      cannot: [
        "take payment; the fee is paid at the court",
        "rent equipment, bibs or a referee",
        "change a hold into a booking; a hold expires by itself",
        "book past 28 days ahead",
        "arrange a league or a season",
      ],
    };
  }

  /**
   * List the free start times for a court over the coming days.
   *
   * :param args: {pitchId, days} or {}.
   * :return: The availability, or a refusal.
   */
  listAvailability(args = {}) {
    return this.store.availability(args.pitchId || null, args.days || 7);
  }

  /**
   * Quote a booking. It changes nothing on the page: the page's own form shows the quote,
   * so the assistant answering a price question never replaces what a visitor entered.
   *
   * :param args: pitchId, date, startTime, hours and players.
   * :return: The quote, or the refusal.
   */
  quoteBooking(args) {
    return this.store.quote(args);
  }

  /**
   * Check a hold, for the confirmation dialog and the operation.
   *
   * :param args: pitchId, date, startTime, hours, players, expectedTotal, name and phone.
   * :return: The check's result.
   */
  checkHold(args) {
    return this.store.checkHold(args);
  }

  /**
   * Hold a court and show it on the page.
   *
   * :param args: pitchId, date, startTime, hours, players, expectedTotal, name and phone.
   * :return: The receipt, or the refusal.
   */
  holdBooking(args) {
    const block = document.getElementById("hold-result");
    if (block) {
      block.textContent = "";
    }
    const result = this.store.hold(args);
    if (result.ok) {
      this.renderHolds();
      this.renderAvailability();
      if (block) {
        block.textContent = `Held: ${result.hold.pitch} on ${result.hold.dateLabel}, ${result.hold.startTime}-${result.hold.endTime}. Hold ${result.code} lasts until ${result.hold.expiresLabel}.`;
      }
    }
    return result;
  }

  /**
   * Show a quote under the quote form.
   *
   * :param quote: What quoteBooking returned.
   */
  showQuote(quote) {
    const block = document.getElementById("quote-result");
    if (!block) {
      return;
    }
    const lines = [
      `${quote.pitch} on ${quote.dateLabel}, ${quote.startTime}-${quote.endTime} for ${quote.hours} hour${quote.hours === 1 ? "" : "s"}.`,
      ...quote.breakdown.map((row) => `${row.label}: ${row.amount}`),
      `Total ${quote.total}, paid at the court.`,
    ];
    block.textContent = lines.join(" ");
  }

  /**
   * Paint the page from the store.
   */
  render() {
    this.renderPitches();
    this.renderAvailability();
    this.renderHolds();
  }

  /**
   * Paint one card per court.
   */
  renderPitches() {
    const list = document.getElementById("pitch-list");
    if (!list) {
      return;
    }
    list.replaceChildren();
    for (const pitch of PitchStore.PITCHES) {
      const card = document.createElement("article");
      card.className = "pitch-card";
      const title = document.createElement("h3");
      title.textContent = pitch.name;
      const facts = document.createElement("dl");
      const rows = [
        ["Surface", pitch.surface],
        ["Players", `Up to ${pitch.capacity}`],
        ["From", `${pitch.basePerHour.toLocaleString("en-US")} KRW an hour`],
        ["Weekend", pitch.weekendPerHour ? `+${pitch.weekendPerHour.toLocaleString("en-US")} KRW an hour` : "No weekend surcharge"],
      ];
      for (const [label, value] of rows) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = value;
        facts.append(term, description);
      }
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Check this court";
      button.addEventListener("click", () => this.pickPitch(pitch));
      card.append(title, facts, button);
      list.append(card);
    }
  }

  /**
   * Put a court in the quote form.
   *
   * :param pitch: The court the visitor chose.
   */
  pickPitch(pitch) {
    const select = document.getElementById("quote-pitch");
    if (select) {
      select.value = pitch.id;
    }
    const date = document.getElementById("quote-date");
    if (date) {
      date.focus();
    }
  }

  /**
   * Paint the free starts for each court over the next days.
   */
  renderAvailability() {
    const body = document.getElementById("availability-body");
    if (!body) {
      return;
    }
    body.replaceChildren();
    const availability = this.store.availability(null, 5);
    if (!availability.ok) {
      return;
    }
    for (const pitch of availability.pitches) {
      for (const day of pitch.days) {
        const row = document.createElement("tr");
        const cells = [
          day.dateLabel,
          pitch.name,
          day.freeStarts.length ? `${day.freeStarts[0]} to ${Dates.clock(Dates.minutes(day.freeStarts[day.freeStarts.length - 1]) + 60)}` : "Fully booked",
          day.perHour || "—",
        ];
        for (const text of cells) {
          const cell = document.createElement("td");
          cell.textContent = text;
          row.append(cell);
        }
        body.append(row);
      }
    }
  }

  /**
   * Paint the live holds.
   */
  renderHolds() {
    const body = document.getElementById("hold-list");
    if (!body) {
      return;
    }
    body.replaceChildren();
    for (const hold of this.store.liveHolds()) {
      const row = document.createElement("tr");
      for (const text of [hold.code, hold.pitch, `${hold.dateLabel}, ${hold.startTime}`, hold.total, `until ${hold.expiresLabel}`]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
      }
      body.append(row);
    }
  }

  /**
   * Fill the court list and attach the page's own handlers.
   */
  bind() {
    const select = document.getElementById("quote-pitch");
    if (select) {
      select.replaceChildren();
      for (const pitch of PitchStore.PITCHES) {
        const option = document.createElement("option");
        option.value = pitch.id;
        option.textContent = pitch.name;
        select.append(option);
      }
    }
    const date = document.getElementById("quote-date");
    if (date) {
      date.value = Dates.iso(Dates.addDays(Dates.today(this.store.now), 1));
    }
    const quoteForm = document.getElementById("quote-form");
    if (quoteForm) {
      quoteForm.addEventListener("submit", (event) => this.submitQuote(event));
    }
    const holdForm = document.getElementById("hold-form");
    if (holdForm) {
      holdForm.addEventListener("submit", (event) => this.submitHold(event));
    }
  }

  /**
   * Take the quote form's values and price the booking.
   *
   * :param event: The submit event.
   */
  submitQuote(event) {
    event.preventDefault();
    const result = this.quoteBooking({
      pitchId: document.getElementById("quote-pitch").value,
      date: document.getElementById("quote-date").value,
      startTime: document.getElementById("quote-start").value,
      hours: Number(document.getElementById("quote-hours").value),
      players: Number(document.getElementById("quote-players").value),
    });
    const block = document.getElementById("quote-result");
    if (result.ok) {
      this.lastQuote = result;
      this.showQuote(result);
    } else if (block) {
      block.textContent = result.reason;
    }
  }

  /**
   * Take the hold form's values and hold the court the last quote priced.
   *
   * :param event: The submit event.
   */
  submitHold(event) {
    event.preventDefault();
    const quote = this.lastQuote;
    if (!quote) {
      const block = document.getElementById("hold-result");
      if (block) {
        block.textContent = "Get a price first, then hold the court.";
      }
      return;
    }
    const result = this.holdBooking({
      pitchId: quote.pitchId,
      date: quote.date,
      startTime: quote.startTime,
      hours: quote.hours,
      players: quote.players,
      expectedTotal: quote.totalKrw,
      name: document.getElementById("hold-name").value,
      phone: document.getElementById("hold-phone").value,
    });
    const block = document.getElementById("hold-result");
    if (block && !result.ok) {
      block.textContent = result.reason;
    }
  }
}

App.page = new PitchPage();
