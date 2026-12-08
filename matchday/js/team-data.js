// The team's data and its rules, with no page code.
//
// js/app.js keeps the page, the page's buttons and the assistant on this one store, so
// both follow the same rules. A refusal is returned as {ok: false, reason, field} and
// changes nothing; only an unexpected failure throws.
import { Dates } from "./dates.js";

export class TeamStore {
  /**
   * The team's fixed facts. Nothing here changes while a visitor uses the page.
   */
  static TEAM = {
    name: "Haesol FC",
    city: "Gimhae",
    founded: 2019,
    level: "Amateur, intermediate (5-a-side and 6-a-side)",
    homePitchId: "haesol-a",
    homePitch: "Haesol Futsal Park, Court A",
    address: "142 Haesol-ro, Gimhae, Gyeongnam, South Korea",
    phone: "+82 55 312 7788",
    matchDay: "Saturday mornings, with a midweek session on Wednesday evenings",
  };

  /**
   * The squad. Positions use the four codes the mercenary slots use.
   */
  static SQUAD = [
    { number: 1, name: "Kim Do-yun", position: "GK", level: "Intermediate" },
    { number: 4, name: "Park Jae-min", position: "DF", level: "Intermediate" },
    { number: 5, name: "Lee Han-sol", position: "DF", level: "Advanced" },
    { number: 6, name: "Choi Min-ho", position: "DF", level: "Intermediate" },
    { number: 7, name: "Jung Woo-jin", position: "MF", level: "Advanced" },
    { number: 8, name: "Seo Ji-hoo", position: "MF", level: "Intermediate" },
    { number: 10, name: "Kang Tae-yang", position: "MF", level: "Advanced" },
    { number: 11, name: "Yoon Seong-min", position: "FW", level: "Advanced" },
    { number: 14, name: "Lim Ha-jun", position: "FW", level: "Intermediate" },
    { number: 17, name: "Oh Se-jin", position: "MF", level: "Intermediate" },
    { number: 19, name: "Han Ji-woo", position: "FW", level: "Beginner" },
    { number: 22, name: "Bae Jun-seo", position: "DF", level: "Intermediate" },
    { number: 24, name: "Shin Yeong-ho", position: "GK", level: "Beginner" },
    { number: 27, name: "Ryu Chan-woo", position: "MF", level: "Intermediate" },
  ];

  /**
   * The hours the team holds at each venue, by weekday (0 is Sunday).
   * A friendly match must start at one of these times.
   */
  static WINDOWS = [
    { weekday: 6, startTime: "10:00", hours: 2, pitchId: "haesol-a" },
    { weekday: 3, startTime: "20:00", hours: 2, pitchId: "gimhae-indoor" },
    { weekday: 0, startTime: "09:00", hours: 2, pitchId: "haesol-a" },
  ];

  /**
   * The sessions the team fills with guest players, and what a guest pays.
   * A slot exists only on these weekdays, inside the team's window.
   */
  static MERCENARY_SESSIONS = [
    { weekday: 6, startTime: "10:00", hours: 2, pitchId: "haesol-a", places: 3, feeKrw: 15000 },
    { weekday: 3, startTime: "20:00", hours: 2, pitchId: "gimhae-indoor", places: 2, feeKrw: 20000 },
  ];

  /**
   * How far ahead the team takes bookings and guests, in days.
   */
  static HORIZON_DAYS = 28;

  /**
   * The smallest and largest squad the team fields for a friendly.
   */
  static MIN_PLAYERS = 10;
  static MAX_PLAYERS = 14;

  /**
   * Start a store with the page's fixed matches and no guests yet.
   *
   * :param now: The moment to read, for tests.
   */
  constructor(now = new Date()) {
    this.now = now;
    this.matches = [];
    this.bookings = [];
    this.codes = new Set();
    this.seedMatches();
  }

  /**
   * Put the team's already-confirmed friendlies on the store, on the next free Saturdays.
   */
  seedMatches() {
    let added = 0;
    for (const date of Dates.upcoming(TeamStore.HORIZON_DAYS, this.now)) {
      if (added >= 2) {
        break;
      }
      const window = this.windowOn(date);
      if (!window || window.weekday !== 0) {
        continue;
      }
      added += 1;
      this.matches.push({
        code: `HS-${String(added).padStart(3, "0")}`,
        date: Dates.iso(date),
        dateLabel: Dates.label(date),
        startTime: window.startTime,
        hours: 2,
        pitchId: window.pitchId,
        players: 11,
        opponent: added === 1 ? "Gimhae United" : "Jangyu Rovers",
      });
    }
  }

  /**
   * Find the team's window on a date.
   *
   * :param date: The date.
   * :return: The window, or null when the team plays nowhere that day.
   */
  windowOn(date) {
    return TeamStore.WINDOWS.find((window) => window.weekday === date.getDay()) || null;
  }

  /**
   * Return the team, the squad and the page's fixed facts.
   *
   * :return: Plain JSON data.
   */
  team() {
    const squad = TeamStore.SQUAD.map((player) => ({ ...player }));
    const byPosition = {};
    for (const player of squad) {
      byPosition[player.position] = (byPosition[player.position] || 0) + 1;
    }
    return {
      team: { ...TeamStore.TEAM },
      squad: squad,
      squadByPosition: byPosition,
      minPlayers: TeamStore.MIN_PLAYERS,
      maxPlayers: TeamStore.MAX_PLAYERS,
    };
  }

  /**
   * List the team's hours for the coming weeks, as dates with their weekdays.
   *
   * :return: A list of windows with today's date first.
   */
  windows() {
    const today = Dates.today(this.now);
    const list = [];
    for (const date of Dates.upcoming(TeamStore.HORIZON_DAYS, this.now)) {
      const window = this.windowOn(date);
      if (!window) {
        continue;
      }
      list.push({
        date: Dates.iso(date),
        dateLabel: Dates.label(date),
        daysFromToday: Dates.daysFromToday(date, today),
        startTime: window.startTime,
        endTime: Dates.clock(Dates.minutes(window.startTime) + window.hours * 60),
        hours: window.hours,
        pitchId: window.pitchId,
      });
    }
    return list;
  }

  /**
   * Work out which positions a session needs, from its date, so the page and the agent
   * always see the same answer for the same day.
   *
   * :param date: The session's date.
   * :return: Two position codes.
   */
  static positionsFor(date) {
    const order = ["GK", "DF", "MF", "FW"];
    const first = date.getDate() % order.length;
    const second = (first + 1 + (date.getMonth() % 2)) % order.length;
    return second === first ? [order[first]] : [order[first], order[second]];
  }

  /**
   * Build the guest slots for the coming weeks.
   *
   * :return: A list of slots, today first.
   */
  slots() {
    const today = Dates.today(this.now);
    const list = [];
    for (const date of Dates.upcoming(TeamStore.HORIZON_DAYS, this.now)) {
      for (const session of TeamStore.MERCENARY_SESSIONS) {
        if (date.getDay() !== session.weekday) {
          continue;
        }
        const id = `${session.weekday === 6 ? "sat" : "wed"}-${Dates.iso(date)}`;
        const taken = this.bookings.filter((booking) => booking.slotId === id);
        list.push({
          slotId: id,
          date: Dates.iso(date),
          dateLabel: Dates.label(date),
          daysFromToday: Dates.daysFromToday(date, today),
          startTime: session.startTime,
          endTime: Dates.clock(Dates.minutes(session.startTime) + session.hours * 60),
          hours: session.hours,
          pitchId: session.pitchId,
          positions: TeamStore.positionsFor(date),
          placesLeft: Math.max(0, session.places - taken.length),
          places: session.places,
          feeKrw: session.feeKrw,
          fee: `${session.feeKrw.toLocaleString("en-US")} KRW`,
          guests: taken.map((booking) => `${booking.playerName} (${booking.position})`),
        });
      }
    }
    return list;
  }

  /**
   * Find one slot by its id.
   *
   * :param slotId: The slot's id.
   * :return: The slot, or null.
   */
  slot(slotId) {
    return this.slots().find((slot) => slot.slotId === slotId) || null;
  }

  /**
   * List the friendlies the team has confirmed.
   *
   * :return: A list of matches, soonest first.
   */
  matchList() {
    return this.matches
      .slice()
      .sort((left, right) => `${left.date}${left.startTime}`.localeCompare(`${right.date}${right.startTime}`))
      .map((match) => ({ ...match }));
  }

  /**
   * Read everything the assistant answers from.
   *
   * :return: The team, the windows, the slots and the matches, as plain JSON.
   */
  state() {
    const today = Dates.today(this.now);
    return {
      today: {
        date: Dates.iso(today),
        label: Dates.label(today),
      },
      bookableUntil: {
        date: Dates.iso(Dates.addDays(today, TeamStore.HORIZON_DAYS - 1)),
        label: Dates.label(Dates.addDays(today, TeamStore.HORIZON_DAYS - 1)),
      },
      ...this.team(),
      windows: this.windows(),
      mercenarySlots: this.slots(),
      matches: this.matchList(),
    };
  }

  /**
   * Check a guest's request without changing anything.
   *
   * :param args: slotId, playerName and position.
   * :return: {ok: true, slot, fee} or {ok: false, reason, field}.
   */
  checkJoin(args) {
    const slot = this.slot(args.slotId);
    if (!slot) {
      return { ok: false, reason: "There is no guest slot with that id on this page.", field: "slotId" };
    }
    const name = String(args.playerName || "").trim();
    if (name.length < 2) {
      return { ok: false, reason: "Give the player's name, at least 2 characters.", field: "playerName" };
    }
    if (name.length > 40) {
      return { ok: false, reason: "Keep the player's name to 40 characters.", field: "playerName" };
    }
    if (!slot.positions.includes(args.position)) {
      return {
        ok: false,
        reason: `This slot needs ${slot.positions.join(" or ")}, so a ${args.position} cannot join it.`,
        field: "position",
      };
    }
    if (slot.placesLeft < 1) {
      return { ok: false, reason: "This slot is full. Choose another one.", field: "slotId" };
    }
    if (this.bookings.some((booking) => booking.slotId === slot.slotId && booking.playerName.toLowerCase() === name.toLowerCase())) {
      return { ok: false, reason: `${name} is already in this slot.`, field: "playerName" };
    }
    if (!Number.isInteger(args.expectedFee) || args.expectedFee !== slot.feeKrw) {
      return {
        ok: false,
        reason: `The fee for this slot is ${slot.fee}. Ask the visitor to agree to ${slot.fee} again.`,
        field: "expectedFee",
      };
    }
    return {
      ok: true,
      slot: slot,
      fee: slot.fee,
      summary: [
        ["Slot", `${slot.dateLabel}, ${slot.startTime}-${slot.endTime}`],
        ["Pitch", slot.pitchId === "gimhae-indoor" ? "Gimhae Indoor Futsal Arena" : "Haesol Futsal Park, Court A"],
        ["Position", args.position],
        ["Player", name],
        ["Fee", slot.fee],
        ["Places left after you join", String(slot.placesLeft - 1)],
      ],
    };
  }

  /**
   * Put a guest in a slot.
   *
   * :param args: slotId, playerName and position.
   * :return: {ok: true, code, slot} or the refusal.
   */
  joinAsMercenary(args) {
    const check = this.checkJoin(args);
    if (!check.ok) {
      return check;
    }
    const code = this.nextCode("HS-M");
    const booking = {
      code: code,
      slotId: check.slot.slotId,
      playerName: String(args.playerName).trim(),
      position: args.position,
      feeKrw: check.slot.feeKrw,
      date: check.slot.date,
      startTime: check.slot.startTime,
    };
    this.bookings.push(booking);
    const slot = this.slot(check.slot.slotId);
    return {
      ok: true,
      code: code,
      playerName: booking.playerName,
      position: booking.position,
      fee: slot.fee,
      slot: slot,
    };
  }

  /**
   * Check a cancellation without changing anything.
   *
   * :param args: code and playerName.
   * :return: {ok: true, booking, slot} or {ok: false, reason, field}.
   */
  checkCancel(args) {
    const code = String(args.code || "").trim().toUpperCase();
    const name = String(args.playerName || "").trim();
    const booking = this.bookings.find((entry) => entry.code === code);
    if (!booking) {
      return { ok: false, reason: "There is no guest booking with that code on this page.", field: "code" };
    }
    if (booking.playerName.toLowerCase() !== name.toLowerCase()) {
      return { ok: false, reason: "The name does not match that booking code.", field: "playerName" };
    }
    const slot = this.slot(booking.slotId);
    return {
      ok: true,
      booking: { ...booking },
      slot: slot,
      summary: [
        ["Booking", booking.code],
        ["Slot", slot ? `${slot.dateLabel}, ${slot.startTime}-${slot.endTime}` : booking.slotId],
        ["Player", `${booking.playerName} (${booking.position})`],
        ["Fee paid", `${booking.feeKrw.toLocaleString("en-US")} KRW`],
        ["Refund", "The session fee is refunded at the pitch on the day; this page takes no payment."],
      ],
    };
  }

  /**
   * Take a guest out of a slot.
   *
   * :param args: code and playerName.
   * :return: {ok: true, code, slot} or the refusal.
   */
  cancelMercenary(args) {
    const check = this.checkCancel(args);
    if (!check.ok) {
      return check;
    }
    this.bookings = this.bookings.filter((entry) => entry.code !== check.booking.code);
    const slot = this.slot(check.booking.slotId);
    return { ok: true, code: check.booking.code, playerName: check.booking.playerName, slot: slot };
  }

  /**
   * Check a friendly match request without changing anything.
   *
   * :param args: date, startTime, hours, pitchId, players, opponentName, quotedTotalKrw.
   * :return: {ok: true, window, total} or {ok: false, reason, field}.
   */
  checkMatch(args) {
    const date = Dates.parse(args.date);
    if (!date) {
      return { ok: false, reason: "Give the match date as YYYY-MM-DD.", field: "date" };
    }
    const today = Dates.today(this.now);
    const offset = Dates.daysFromToday(date, today);
    if (offset < 0) {
      return { ok: false, reason: "That date has passed. Pick a coming date.", field: "date" };
    }
    if (offset > TeamStore.HORIZON_DAYS - 1) {
      return {
        ok: false,
        reason: `The team takes match bookings at most ${TeamStore.HORIZON_DAYS} days ahead.`,
        field: "date",
      };
    }
    const window = this.windowOn(date);
    if (!window) {
      return {
        ok: false,
        reason: "The team plays only on Saturdays, Sundays and Wednesday evenings, so there is no slot that day.",
        field: "date",
      };
    }
    if (args.startTime !== window.startTime) {
      return {
        ok: false,
        reason: `That day's window starts at ${window.startTime}. Pick ${window.startTime}.`,
        field: "startTime",
      };
    }
    if (!Number.isInteger(args.hours) || args.hours < 1 || args.hours > window.hours) {
      return {
        ok: false,
        reason: `Book between 1 and ${window.hours} hours in this window.`,
        field: "hours",
      };
    }
    if (!Number.isInteger(args.players) || args.players < TeamStore.MIN_PLAYERS || args.players > TeamStore.MAX_PLAYERS) {
      return {
        ok: false,
        reason: `A friendly needs ${TeamStore.MIN_PLAYERS} to ${TeamStore.MAX_PLAYERS} players on the team sheet.`,
        field: "players",
      };
    }
    const opponent = String(args.opponentName || "").trim();
    if (opponent.length < 2 || opponent.length > 60) {
      return { ok: false, reason: "Give the opponent's name, 2 to 60 characters.", field: "opponentName" };
    }
    if (this.matches.some((match) => match.date === args.date && match.startTime === args.startTime)) {
      return {
        ok: false,
        reason: "The team already has a match in that window. Pick another Saturday or Sunday.",
        field: "date",
      };
    }
    if (args.pitchId !== window.pitchId) {
      return {
        ok: false,
        reason: `That window is held at ${window.pitchId}. Leave the pitch as it is.`,
        field: "pitchId",
      };
    }
    if (!Number.isInteger(args.quotedTotalKrw) || args.quotedTotalKrw < 0) {
      return {
        ok: false,
        reason: "Pass the pitch total PitchBook quoted, in KRW, so the visitor confirms the real price.",
        field: "quotedTotalKrw",
      };
    }
    return {
      ok: true,
      window: {
        ...window,
        date: args.date,
        dateLabel: Dates.label(date),
        endTime: Dates.clock(Dates.minutes(window.startTime) + args.hours * 60),
      },
      summary: [
        ["Opponent", opponent],
        ["Kick-off", `${Dates.label(date)}, ${window.startTime}`],
        ["Hours", String(args.hours)],
        ["Team sheet", `${args.players} players`],
        ["Pitch", args.pitchId === "gimhae-indoor" ? "Gimhae Indoor Futsal Arena" : "Haesol Futsal Park, Court A"],
        ["Pitch total quoted by PitchBook", `${args.quotedTotalKrw.toLocaleString("en-US")} KRW`],
        ["Next step", "PitchBook holds the court in its own window after this."],
      ],
    };
  }

  /**
   * Confirm a friendly and record it.
   *
   * :param args: date, startTime, hours, pitchId, players, opponentName, quotedTotalKrw.
   * :return: {ok: true, code, match} or the refusal.
   */
  confirmMatch(args) {
    const check = this.checkMatch(args);
    if (!check.ok) {
      return check;
    }
    const code = this.nextCode("HS-F");
    const match = {
      code: code,
      date: args.date,
      dateLabel: check.window.dateLabel,
      startTime: args.startTime,
      hours: args.hours,
      pitchId: args.pitchId,
      players: args.players,
      opponent: String(args.opponentName).trim(),
      quotedTotalKrw: args.quotedTotalKrw,
    };
    this.matches.push(match);
    return { ok: true, code: code, match: { ...match } };
  }

  /**
   * Make a code that no booking here uses.
   *
   * :param prefix: The booking kind.
   * :return: The new code.
   */
  nextCode(prefix) {
    let index = this.bookings.length + this.matches.length + 1;
    let code = `${prefix}-${String(index).padStart(3, "0")}`;
    while (this.codes.has(code)) {
      index += 1;
      code = `${prefix}-${String(index).padStart(3, "0")}`;
    }
    this.codes.add(code);
    return code;
  }
}
