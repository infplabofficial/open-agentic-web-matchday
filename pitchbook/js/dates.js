// Date helpers shared by the page and its actions.
//
// Every date is worked out from the clock each time it is asked for, never from a value
// the page set when it loaded: a tab can stay open past midnight, and the agent has no
// clock of its own. Each date comes back in both forms the actions use: "2026-12-12",
// and "Sat, Dec 12, 2026", so the model has to work out neither the weekday nor the order.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export class Dates {
  /**
   * Today's date at local midnight.
   *
   * :param now: The moment to read, for tests.
   * :return: A Date at 00:00 local time.
   */
  static today(now = new Date()) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  /**
   * Add whole days to a date.
   *
   * :param date: The starting date.
   * :param days: How many days to add.
   * :return: A new Date.
   */
  static addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  }

  /**
   * Format a date as the actions take it.
   *
   * :param date: A Date.
   * :return: "YYYY-MM-DD".
   */
  static iso(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  }

  /**
   * Format a date as a visitor reads it.
   *
   * :param date: A Date.
   * :return: "Sat, Dec 12, 2026".
   */
  static label(date) {
    return `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  }

  /**
   * Read "YYYY-MM-DD" as a local date.
   *
   * :param iso: The date text.
   * :return: A Date at local midnight, or null when the text is not a real date.
   */
  static parse(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      return null;
    }
    const [year, month, day] = iso.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    // Reject 2026-02-30 and other days the calendar rolls over.
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return null;
    }
    return date;
  }

  /**
   * Say how many days after today a date is.
   *
   * :param date: The date to compare.
   * :param today: Today at local midnight.
   * :return: 0 for today, 1 for tomorrow, negative for a past day.
   */
  static daysFromToday(date, today = Dates.today()) {
    return Math.round((date.getTime() - today.getTime()) / 86400000);
  }

  /**
   * Read "HH:MM" as minutes after midnight.
   *
   * :param text: The time text.
   * :return: Minutes, or null when the text is not a time.
   */
  static minutes(text) {
    if (typeof text !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) {
      return null;
    }
    const [hours, minutes] = text.split(":").map(Number);
    return hours * 60 + minutes;
  }

  /**
   * Format minutes after midnight as "HH:MM".
   *
   * :param minutes: Minutes after midnight.
   * :return: The time text.
   */
  static clock(minutes) {
    const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
    const rest = String(minutes % 60).padStart(2, "0");
    return `${hours}:${rest}`;
  }

  /**
   * Say whether a day is a weekend.
   *
   * :param date: The date.
   * :return: True for Saturday and Sunday.
   */
  static isWeekend(date) {
    return date.getDay() === 0 || date.getDay() === 6;
  }

  /**
   * List the dates from today to a number of days ahead.
   *
   * :param days: How many days to include, today first.
   * :param now: The moment to read, for tests.
   * :return: A list of dates.
   */
  static upcoming(days, now = new Date()) {
    const today = Dates.today(now);
    const list = [];
    for (let index = 0; index < days; index += 1) {
      list.push(Dates.addDays(today, index));
    }
    return list;
  }
}
