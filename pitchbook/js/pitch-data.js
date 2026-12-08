// PitchBook's courts, prices and booking rules, with no page code.
//
// js/app.js keeps the page, its buttons and the assistant on this one store, so all three
// follow the same rules. A refusal is returned as {ok: false, reason, field} and changes
// nothing; only an unexpected failure throws.
import { Dates } from "./dates.js";

export class PitchStore {
  /**
   * The courts, with the hourly rate each one starts from.
   * Surcharges are added per hour; the price breakdown in quote() shows them.
   */
  static PITCHES = [
    {
      id: "haesol-a",
      name: "Haesol Futsal Park — Court A",
      venue: "Haesol Futsal Park",
      surface: "Outdoor artificial turf, fenced",
      indoor: false,
      capacity: 12,
      basePerHour: 40000,
      weekendPerHour: 10000,
    },
    {
      id: "haesol-b",
      name: "Haesol Futsal Park — Court B",
      venue: "Haesol Futsal Park",
      surface: "Outdoor artificial turf, fenced",
      indoor: false,
      capacity: 10,
      basePerHour: 35000,
      weekendPerHour: 5000,
    },
    {
      id: "gimhae-indoor",
      name: "Gimhae Indoor Futsal Arena",
      venue: "Gimhae Indoor Futsal Arena",
      surface: "Indoor sprung floor",
      indoor: true,
      capacity: 10,
      basePerHour: 60000,
      weekendPerHour: 0,
    },
  ];

  /**
   * The rules every booking follows.
   */
  static RULES = {
    openFrom: "08:00",
    openUntil: "22:00",
    minHours: 1,
    maxHours: 3,
    horizonDays: 28,
    holdMinutes: 30,
    peakFrom: "18:00",
    peakPerHour: 8000,
    lightsFrom: "19:00",
    lightsPerHour: 5000,
  };

  /**
   * The venue's fixed facts, for the page and the assistant.
   */
  static VENUE = {
    name: "PitchBook Gimhae",
    address: "88 Haesol-ro, Gimhae, Gyeongnam, South Korea",
    phone: "+82 55 312 9900",
    email: "courts@pitchbook.example",
  };

  /**
   * The standing bookings that repeat every week, so a visitor sees a real calendar.
   * Each entry blocks that weekday and these hours on that pitch.
   */
  static STANDING = [
    { pitchId: "haesol-a", weekday: 6, startTime: "08:00", hours: 2, label: "Gimhae amateur league" },
    { pitchId: "haesol-a", weekday: 0, startTime: "12:00", hours: 2, label: "Youth academy" },
    { pitchId: "haesol-b", weekday: 5, startTime: "20:00", hours: 2, label: "Friday night league" },
    { pitchId: "gimhae-indoor", weekday: 3, startTime: "18:00", hours: 2, label: "School futsal club" },
  ];

  /**
   * Start a store with no holds.
   *
   * :param now: The moment to read, for tests.
   */
  constructor(now = new Date()) {
    this.now = now;
    this.holds = [];
    this.codes = new Set();
  }

  /**
   * List the courts without their prices, for a page that only needs the names.
   *
   * :return: The court ids.
   */
  static pitchIds() {
    return PitchStore.PITCHES.map((pitch) => pitch.id);
  }

  /**
   * Find one court.
   *
   * :param pitchId: The court's id.
   * :return: The court, or null.
   */
  static pitch(pitchId) {
    return PitchStore.PITCHES.find((pitch) => pitch.id === pitchId) || null;
  }

  /**
   * Work out the hourly rate for a court at a date and start time.
   *
   * :param pitch: The court.
   * :param date: The booking's date.
   * :param startMinutes: The start, in minutes after midnight.
   * :return: The per-hour rate and the lines that make it up.
   */
  static hourly(pitch, date, startMinutes) {
    const weekend = Dates.isWeekend(date);
    const peak = !weekend && startMinutes >= Dates.minutes(PitchStore.RULES.peakFrom);
    const lights = !pitch.indoor && startMinutes >= Dates.minutes(PitchStore.RULES.lightsFrom);
    const lines = [{ label: `Base rate, ${pitch.name}`, perHour: pitch.basePerHour }];
    let perHour = pitch.basePerHour;
    if (weekend && pitch.weekendPerHour > 0) {
      lines.push({ label: "Weekend rate", perHour: pitch.weekendPerHour });
      perHour += pitch.weekendPerHour;
    }
    if (peak) {
      lines.push({ label: "Weekday evening peak", perHour: PitchStore.RULES.peakPerHour });
      perHour += PitchStore.RULES.peakPerHour;
    }
    if (lights) {
      lines.push({ label: "Floodlights", perHour: PitchStore.RULES.lightsPerHour });
      perHour += PitchStore.RULES.lightsPerHour;
    }
    return { perHour: perHour, lines: lines };
  }

  /**
   * Price a booking and say whether the court is free.
   *
   * :param pitch: The court.
   * :param date: The date.
   * :param startTime: The start as "HH:MM".
   * :param hours: How many hours.
   * :return: {totalKrw, perHour, breakdown} or null when the time is not a time.
   */
  static price(pitch, date, startTime, hours) {
    const startMinutes = Dates.minutes(startTime);
    if (startMinutes === null) {
      return null;
    }
    const { perHour, lines } = PitchStore.hourly(pitch, date, startMinutes);
    const breakdown = lines.map((line) => ({
      label: line.label,
      amountKrw: line.perHour * hours,
      amount: `${(line.perHour * hours).toLocaleString("en-US")} KRW`,
    }));
    const totalKrw = perHour * hours;
    return {
      perHourKrw: perHour,
      perHour: `${perHour.toLocaleString("en-US")} KRW`,
      hours: hours,
      totalKrw: totalKrw,
      total: `${totalKrw.toLocaleString("en-US")} KRW`,
      breakdown: breakdown,
    };
  }

  /**
   * Say which part of the booking clashes with a standing booking or a hold.
   *
   * :param pitchId: The court's id.
   * :param date: The booking's date.
   * :param startTime: The start as "HH:MM".
   * :param hours: How many hours.
   * :return: The clash's owner, or null when the court is free.
   */
  clash(pitchId, date, startTime, hours) {
    const start = Dates.minutes(startTime);
    const end = start + hours * 60;
    for (const booking of PitchStore.STANDING) {
      if (booking.pitchId !== pitchId || booking.weekday !== date.getDay()) {
        continue;
      }
      const bookingStart = Dates.minutes(booking.startTime);
      const bookingEnd = bookingStart + booking.hours * 60;
      if (start < bookingEnd && bookingStart < end) {
        return { kind: "booking", label: booking.label };
      }
    }
    for (const hold of this.liveHolds()) {
      if (hold.pitchId !== pitchId || hold.date !== Dates.iso(date)) {
        continue;
      }
      const holdStart = Dates.minutes(hold.startTime);
      const holdEnd = holdStart + hold.hours * 60;
      if (start < holdEnd && holdStart < end) {
        return { kind: "hold", label: `a hold until ${hold.expiresLabel}` };
      }
    }
    return null;
  }

  /**
   * List the holds that have not expired.
   *
   * :return: The live holds.
   */
  liveHolds() {
    const now = this.now.getTime();
    return this.holds.filter((hold) => hold.expiresAt > now);
  }

  /**
   * List what a court costs and when it is free over the coming days.
   *
   * :param pitchId: The court's id, or nothing for every court.
   * :param days: How many days to list, at most 28.
   * :return: The courts, the rules and the free starts, or a refusal.
   */
  availability(pitchId, days = 7) {
    const pitches = pitchId ? [PitchStore.pitch(pitchId)].filter(Boolean) : PitchStore.PITCHES;
    if (!pitches.length) {
      return { ok: false, reason: "There is no court with that id on this page.", field: "pitchId" };
    }
    const count = Math.min(Math.max(Number(days) || 7, 1), PitchStore.RULES.horizonDays);
    const list = [];
    for (const pitch of pitches) {
      const dates = [];
      for (const date of Dates.upcoming(count, this.now)) {
        const starts = [];
        const open = Dates.minutes(PitchStore.RULES.openFrom);
        const close = Dates.minutes(PitchStore.RULES.openUntil);
        for (let start = open; start + 60 <= close; start += 60) {
          const startTime = Dates.clock(start);
          if (this.clash(pitch.id, date, startTime, 1)) {
            continue;
          }
          const price = PitchStore.price(pitch, date, startTime, 1);
          starts.push({
            startTime: startTime,
            hours: 1,
            perHour: price.perHour,
            perHourKrw: price.perHourKrw,
          });
        }
        dates.push({
          date: Dates.iso(date),
          dateLabel: Dates.label(date),
          freeStarts: starts.map((entry) => entry.startTime),
          perHour: starts.length ? starts[0].perHour : null,
          perHourKrw: starts.length ? starts[0].perHourKrw : null,
        });
      }
      list.push({
        id: pitch.id,
        name: pitch.name,
        venue: pitch.venue,
        surface: pitch.surface,
        indoor: pitch.indoor,
        capacity: pitch.capacity,
        basePerHour: `${pitch.basePerHour.toLocaleString("en-US")} KRW`,
        weekendPerHour: `${pitch.weekendPerHour.toLocaleString("en-US")} KRW`,
        days: dates,
      });
    }
    return { ok: true, pitches: list };
  }

  /**
   * Read everything the assistant answers from.
   *
   * :return: The courts, the rules, the holds and the page's facts, as plain JSON.
   */
  state() {
    const today = Dates.today(this.now);
    return {
      today: { date: Dates.iso(today), label: Dates.label(today) },
      bookableUntil: {
        date: Dates.iso(Dates.addDays(today, PitchStore.RULES.horizonDays - 1)),
        label: Dates.label(Dates.addDays(today, PitchStore.RULES.horizonDays - 1)),
      },
      venue: { ...PitchStore.VENUE },
      rules: {
        openFrom: PitchStore.RULES.openFrom,
        openUntil: PitchStore.RULES.openUntil,
        minHours: PitchStore.RULES.minHours,
        maxHours: PitchStore.RULES.maxHours,
        holdMinutes: PitchStore.RULES.holdMinutes,
        peakFrom: `${PitchStore.RULES.peakFrom} on weekdays, +${PitchStore.RULES.peakPerHour.toLocaleString("en-US")} KRW an hour`,
        lightsFrom: `${PitchStore.RULES.lightsFrom}, outdoor courts only, +${PitchStore.RULES.lightsPerHour.toLocaleString("en-US")} KRW an hour`,
      },
      pitches: PitchStore.PITCHES.map((pitch) => ({
        id: pitch.id,
        name: pitch.name,
        venue: pitch.venue,
        surface: pitch.surface,
        indoor: pitch.indoor,
        capacity: pitch.capacity,
        basePerHour: `${pitch.basePerHour.toLocaleString("en-US")} KRW`,
        weekendPerHour: `${pitch.weekendPerHour.toLocaleString("en-US")} KRW`,
      })),
      availability: this.availability(null, 14).pitches,
      holds: this.liveHolds().map((hold) => ({
        code: hold.code,
        pitchId: hold.pitchId,
        date: hold.date,
        dateLabel: hold.dateLabel,
        startTime: hold.startTime,
        endTime: hold.endTime,
        hours: hold.hours,
        total: hold.total,
        expiresLabel: hold.expiresLabel,
      })),
    };
  }

  /**
   * Check a booking's arguments that do not depend on the calendar.
   *
   * :param args: pitchId, date, startTime, hours and players.
   * :return: {ok: true, pitch, date, startMinutes, price} or a refusal.
   */
  checkQuote(args) {
    const pitch = PitchStore.pitch(args.pitchId);
    if (!pitch) {
      return { ok: false, reason: "There is no court with that id on this page.", field: "pitchId" };
    }
    const date = Dates.parse(args.date);
    if (!date) {
      return { ok: false, reason: "Give the date as YYYY-MM-DD.", field: "date" };
    }
    const offset = Dates.daysFromToday(date, Dates.today(this.now));
    if (offset < 0) {
      return { ok: false, reason: "That date has passed. Pick a coming date.", field: "date" };
    }
    if (offset > PitchStore.RULES.horizonDays - 1) {
      return {
        ok: false,
        reason: `Courts are booked at most ${PitchStore.RULES.horizonDays} days ahead.`,
        field: "date",
      };
    }
    const startMinutes = Dates.minutes(args.startTime);
    if (startMinutes === null) {
      return { ok: false, reason: "Give the start time as HH:MM, such as 10:00.", field: "startTime" };
    }
    if (startMinutes % 60 !== 0) {
      return { ok: false, reason: "Bookings start on the hour, such as 10:00.", field: "startTime" };
    }
    if (startMinutes < Dates.minutes(PitchStore.RULES.openFrom)) {
      return {
        ok: false,
        reason: `The courts open at ${PitchStore.RULES.openFrom}.`,
        field: "startTime",
      };
    }
    if (!Number.isInteger(args.hours) || args.hours < PitchStore.RULES.minHours || args.hours > PitchStore.RULES.maxHours) {
      return {
        ok: false,
        reason: `Book between ${PitchStore.RULES.minHours} and ${PitchStore.RULES.maxHours} hours.`,
        field: "hours",
      };
    }
    if (startMinutes + args.hours * 60 > Dates.minutes(PitchStore.RULES.openUntil)) {
      return {
        ok: false,
        reason: `The courts close at ${PitchStore.RULES.openUntil}, so that booking runs too late.`,
        field: "startTime",
      };
    }
    if (!Number.isInteger(args.players) || args.players < 1) {
      return { ok: false, reason: "Give how many players are coming, at least 1.", field: "players" };
    }
    if (args.players > pitch.capacity) {
      return {
        ok: false,
        reason: `${pitch.name} takes at most ${pitch.capacity} players.`,
        field: "players",
      };
    }
    const clash = this.clash(pitch.id, date, args.startTime, args.hours);
    if (clash) {
      return {
        ok: false,
        reason: `${pitch.name} is taken from ${args.startTime} on ${Dates.label(date)} by ${clash.label}. Pick another start time; website_get_pitch_state lists the free ones.`,
        field: "startTime",
      };
    }
    const price = PitchStore.price(pitch, date, args.startTime, args.hours);
    return {
      ok: true,
      pitch: pitch,
      date: date,
      price: price,
      endTime: Dates.clock(startMinutes + args.hours * 60),
    };
  }

  /**
   * Quote a booking without holding it.
   *
   * :param args: pitchId, date, startTime, hours and players.
   * :return: The quote, or the refusal.
   */
  quote(args) {
    const check = this.checkQuote(args);
    if (!check.ok) {
      return check;
    }
    return {
      ok: true,
      available: true,
      pitchId: check.pitch.id,
      pitch: check.pitch.name,
      date: args.date,
      dateLabel: Dates.label(check.date),
      startTime: args.startTime,
      endTime: check.endTime,
      hours: args.hours,
      players: args.players,
      ...check.price,
    };
  }

  /**
   * Check a hold, including the visitor's details and the total they agreed to.
   *
   * :param args: pitchId, date, startTime, hours, players, expectedTotal, name and phone.
   * :return: {ok: true, quote, summary} or {ok: false, reason, field}.
   */
  checkHold(args) {
    const quote = this.quote(args);
    if (!quote.ok) {
      return quote;
    }
    if (!Number.isInteger(args.expectedTotal) || args.expectedTotal !== quote.totalKrw) {
      return {
        ok: false,
        reason: `The court now costs ${quote.total} for those hours, not ${Number(args.expectedTotal).toLocaleString("en-US")} KRW. Tell the visitor the new total and ask again.`,
        field: "expectedTotal",
      };
    }
    const name = String(args.name || "").trim();
    if (name.length < 2 || name.length > 40) {
      return { ok: false, reason: "Give a name of 2 to 40 characters.", field: "name" };
    }
    const phone = String(args.phone || "").trim();
    if (!/^\+?[0-9][0-9 -]{6,18}$/.test(phone)) {
      return {
        ok: false,
        reason: "Give a phone number with 7 to 19 digits, spaces, hyphens or a leading +.",
        field: "phone",
      };
    }
    return {
      ok: true,
      quote: quote,
      summary: [
        ["Court", quote.pitch],
        ["When", `${quote.dateLabel}, ${quote.startTime}-${quote.endTime}`],
        ["Hours", String(quote.hours)],
        ["Players", String(quote.players)],
        ["Total", quote.total],
        ["Paid at the court", `${quote.perHour} an hour; this page takes no payment`],
        ["Hold", `The court is held for ${PitchStore.RULES.holdMinutes} minutes`],
        ["Name", name],
        ["Phone", phone],
      ],
    };
  }

  /**
   * Hold a court and return the hold's code.
   *
   * :param args: pitchId, date, startTime, hours, players, expectedTotal, name and phone.
   * :return: {ok: true, code, hold} or the refusal.
   */
  hold(args) {
    const check = this.checkHold(args);
    if (!check.ok) {
      return check;
    }
    const code = this.nextCode();
    const expiresAt = this.now.getTime() + PitchStore.RULES.holdMinutes * 60000;
    const expires = new Date(expiresAt);
    const hold = {
      code: code,
      pitchId: check.quote.pitchId,
      pitch: check.quote.pitch,
      date: check.quote.date,
      dateLabel: check.quote.dateLabel,
      startTime: check.quote.startTime,
      endTime: check.quote.endTime,
      hours: check.quote.hours,
      players: check.quote.players,
      totalKrw: check.quote.totalKrw,
      total: check.quote.total,
      name: String(args.name).trim(),
      expiresAt: expiresAt,
      expiresLabel: Dates.clock(expires.getHours() * 60 + expires.getMinutes()),
    };
    this.holds.push(hold);
    return { ok: true, code: code, hold: { ...hold } };
  }

  /**
   * Make a hold code no other hold here uses.
   *
   * :return: The new code, such as PB-H-001.
   */
  nextCode() {
    let index = this.holds.length + 1;
    let code = `PB-H-${String(index).padStart(3, "0")}`;
    while (this.codes.has(code)) {
      index += 1;
      code = `PB-H-${String(index).padStart(3, "0")}`;
    }
    this.codes.add(code);
    return code;
  }
}
