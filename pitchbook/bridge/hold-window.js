// The hold this site shares with other agent sites. bridge-actions.js registers it.
//
// A partner's hold runs in a window on this site that the visitor sees, not in the
// partner's page. This module shows there what will be held, its price, and a form for
// the visitor's own name and phone number. The calling assistant gets back only the hold
// code and what was held, never what the visitor typed.
import { Dates } from "../js/dates.js";
import { PitchStore } from "../js/pitch-data.js";

/**
 * Shares one hold, made in one call, with the rules the page's own form uses.
 *
 * The window starts a fresh store, like a fresh page, so it cannot see what the visitor
 * did on the site's page. The hold lives in this window for its 30 minutes; a real venue
 * would keep it on its own server.
 */
export class HoldWindow {
  /**
   * The sites allowed to make this hold, as exact origins with the port. Never "*".
   */
  static CALLERS = [
    "https://matchday-haesol.pages.dev",
  ];

  /**
   * The visitor's own details, which the agents never see.
   */
  static FIELDS = [
    {
      name: "name",
      label: "Name",
      type: "text",
      autocomplete: "name",
      maxLength: 40,
    },
    {
      name: "phone",
      label: "Mobile phone",
      type: "tel",
      autocomplete: "tel",
      maxLength: 20,
    },
  ];

  /**
   * The venue's name, for the window's header and title.
   */
  static SITE_NAME = "PitchBook Gimhae";

  /**
   * The confirm button's label, which says what it does.
   */
  static CONFIRM_LABEL = "Hold the court";

  /**
   * Describe the shared hold.
   *
   * :return: The action definition.
   */
  static definition() {
    return {
      name: "hold_booking",
      // A window opens on this site, where the visitor types their own details, so the
      // agent must never ask for them.
      description: "Hold one court for 30 minutes. A window opens on this site, where the visitor checks it and types their own name and phone number, so never ask for them. It returns only once the visitor has confirmed or cancelled there: with ok true, the court is held and the window has closed. Returns the hold code and what was held, or ok false with the site's reason, such as the visitor cancelling. Takes no payment.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: HoldWindow.CALLERS,
      // The form below shows the hold and asks the visitor to confirm or cancel, so the
      // bridge's generic dialog of the raw arguments is not needed.
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["pitchId", "date", "startTime", "hours", "players", "expectedTotal"],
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
            description: "The total in KRW website_quote_booking returned, which the visitor agreed to.",
          },
        },
      },
      execute: HoldWindow.start,
    };
  }

  /**
   * Check the request with the site's rules, then ask the visitor in this window.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the visitor's cancel.
   */
  static start(args, context) {
    const store = new PitchStore();
    const quote = store.checkQuote(args);
    // A request the site would refuse gets no form, only the site's reason.
    if (!quote.ok) {
      return { ok: false, reason: quote.reason };
    }
    if (args.expectedTotal !== quote.price.totalKrw) {
      return {
        ok: false,
        reason: `The court now costs ${quote.price.total}, not ${Number(args.expectedTotal).toLocaleString("en-US")} KRW. Tell the visitor the new total and ask again.`,
      };
    }
    const state = {
      store: store,
      request: args,
      quote: quote,
      caller: HoldWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(HoldWindow.showForm.bind(null, state));
  }

  /**
   * Read a caller's host, for the window's own sentence.
   *
   * :param origin: The calling site's origin, such as https://matchday-haesol.pages.dev.
   * :return: The host, or "another site".
   */
  static hostOf(origin) {
    try {
      return new URL(String(origin)).host;
    } catch (error) {
      return "another site";
    }
  }

  /**
   * Show what will be held and the details form, and wait for the visitor.
   *
   * :param state: The store, the request, the quote and whether the form is done.
   * :param resolve: Resolves the action with its result.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = HoldWindow.SITE_NAME;
    HoldWindow.addStyles();
    const box = HoldWindow.element("main", "");
    box.append(
      HoldWindow.intro(state),
      HoldWindow.summaryCard(state),
      HoldWindow.form(state, box),
    );
    document.body.append(HoldWindow.header(), box);
    state.form.elements[HoldWindow.FIELDS[0].name].focus();
  }

  /**
   * Add the site's stylesheet to the page head.
   */
  static addStyles() {
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);
  }

  /**
   * Make the site's header, with its name, so the visitor sees whose window this is.
   *
   * :return: The header element.
   */
  static header() {
    const header = document.createElement("header");
    header.append(HoldWindow.element("span", HoldWindow.SITE_NAME, "brand"));
    return header;
  }

  /**
   * Say which site asked for this, and where the visitor's details go.
   *
   * :param state: The window's state, with the caller's host.
   * :return: The intro section.
   */
  static intro(state) {
    const intro = HoldWindow.element("section", "", "intro");
    intro.append(
      HoldWindow.element("h1", "Hold this court"),
      HoldWindow.element("p", `The assistant on ${state.caller} asked us to hold a court for you. Type your details here, not in the chat. When you confirm, its chat gets the hold code and what was held, not your details.`),
    );
    return intro;
  }

  /**
   * Show what will be held and what it costs, with the venue's own terms.
   *
   * :param state: The window's state, with the quote.
   * :return: The summary section.
   */
  static summaryCard(state) {
    const card = HoldWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "What you are holding");
    const quote = state.quote;
    const lines = [
      `${quote.pitch.name} on ${Dates.label(quote.date)}, ${quote.startTime}-${quote.endTime}.`,
      `${quote.price.hours} hour${quote.price.hours === 1 ? "" : "s"}, ${quote.price.perHour} an hour.`,
      ...quote.price.breakdown.map((row) => `${row.label}: ${row.amount}`),
      `Total ${quote.price.total}, paid at the court. Nothing is paid here.`,
      `The court is held for ${PitchStore.RULES.holdMinutes} minutes and then released by itself.`,
    ];
    for (const line of lines) {
      card.append(HoldWindow.element("p", line));
    }
    return card;
  }

  /**
   * Make the details form, with the confirm button and Cancel.
   *
   * :param state: The window's state. The form and its error lines are stored on it.
   * @param box: The window's content, replaced once the visitor confirms or cancels.
   * :return: The form.
   */
  static form(state, box) {
    const form = HoldWindow.element("form", "", "panel form");
    form.noValidate = true;
    state.form = form;
    state.messages = {};
    state.messages.request = HoldWindow.message("request");
    state.messages.request.setAttribute("role", "alert");
    const fieldset = document.createElement("fieldset");
    fieldset.append(HoldWindow.element("legend", "Your details"));
    for (const field of HoldWindow.FIELDS) {
      fieldset.append(HoldWindow.field(state, field));
    }
    const confirmButton = HoldWindow.element("button", HoldWindow.CONFIRM_LABEL);
    confirmButton.type = "submit";
    const cancelButton = HoldWindow.element("button", "Cancel", "secondary");
    cancelButton.type = "button";
    const actions = HoldWindow.element("div", "", "actions");
    actions.append(confirmButton, cancelButton);
    form.append(state.messages.request, fieldset, actions);
    form.addEventListener("submit", HoldWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", HoldWindow.cancel.bind(null, state, box));
    return form;
  }

  /**
   * Make one labelled input with its error line.
   *
   * :param state: The window's state. The field's error line is stored on it.
   * :param field: The field from FIELDS.
   * :return: The field's wrapper.
   */
  static field(state, field) {
    const id = `write-${field.name}`;
    const wrap = HoldWindow.element("div", "", "field");
    const label = HoldWindow.element("label", field.label);
    label.htmlFor = id;
    const input = document.createElement("input");
    input.id = id;
    input.name = field.name;
    input.type = field.type;
    input.autocomplete = field.autocomplete;
    input.maxLength = field.maxLength;
    input.required = true;
    state.messages[field.name] = HoldWindow.message(field.name);
    input.setAttribute("aria-describedby", state.messages[field.name].id);
    wrap.append(label, input, state.messages[field.name]);
    return wrap;
  }

  /**
   * Check the details with the site's rules, and hold the court when they pass.
   *
   * :param state: The window's state, with the form, the request and the resolver.
   * :param box: The window's content, replaced once the hold is made.
   * :param event: The submit event.
   */
  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    const details = {};
    for (const field of HoldWindow.FIELDS) {
      details[field.name] = state.form.elements[field.name].value;
    }
    const done = state.store.hold({
      pitchId: state.request.pitchId,
      date: state.request.date,
      startTime: state.request.startTime,
      hours: state.request.hours,
      players: state.request.players,
      expectedTotal: state.request.expectedTotal,
      name: details.name,
      phone: details.phone,
    });
    if (!done.ok) {
      HoldWindow.showErrors(state, { [done.field || "request"]: done.reason });
      return;
    }
    state.done = true;
    box.replaceChildren(HoldWindow.confirmation(state, done));
    state.resolve(HoldWindow.result(done));
  }

  /**
   * Show each error under its field, mark the field invalid, and focus the first one.
   *
   * :param state: The window's state, with the form and its error lines.
   * :param errors: The site's errors by field name, empty when all is fine.
   */
  static showErrors(state, errors) {
    let first = null;
    for (const name of Object.keys(state.messages)) {
      const text = errors[name] || "";
      state.messages[name].textContent = text;
      state.messages[name].hidden = !text;
      const input = state.form.elements[name];
      if (input) {
        input.setAttribute("aria-invalid", text ? "true" : "false");
        if (text && !first) {
          first = input;
        }
      }
    }
    first?.focus();
  }

  /**
   * Show the result in this window, with the details the visitor typed, so they can check
   * them here.
   *
   * :param state: The window's state, with the caller's host.
   * :param done: The site's result, with its hold.
   * :return: The confirmation section.
   */
  static confirmation(state, done) {
    const box = HoldWindow.element("section", "", "confirmation");
    const hold = done.hold;
    box.append(
      HoldWindow.element("h2", "Held"),
      HoldWindow.element("p", `Your hold code is ${done.code}.`),
      HoldWindow.element("p", `${hold.pitch} on ${hold.dateLabel}, ${hold.startTime}-${hold.endTime}. Total ${hold.total}, paid at the court.`),
      HoldWindow.element("p", `It lasts until ${hold.expiresLabel}. This window closes now, and the chat on ${state.caller} shows the code too.`),
    );
    return box;
  }

  /**
   * End the action without a hold, after the visitor clicks Cancel.
   *
   * :param state: The resolver, the caller's host and whether the form is done.
   * :param box: The window's content.
   */
  static cancel(state, box) {
    if (state.done) {
      return;
    }
    state.done = true;
    const notice = HoldWindow.element("section", "", "panel");
    notice.append(
      HoldWindow.element("h2", "Cancelled"),
      HoldWindow.element("p", `Nothing was held. This window closes now, and the chat on ${state.caller} carries on.`),
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      reason: "The visitor cancelled in this site's window. Nothing was held.",
    });
  }

  /**
   * Describe the result for the calling assistant. It leaves out what the visitor typed.
   *
   * :param done: The site's result.
   * :return: The code and what was held.
   */
  static result(done) {
    const hold = done.hold;
    return {
      ok: true,
      reference: done.code,
      pitch: hold.pitch,
      date: hold.date,
      startTime: hold.startTime,
      endTime: hold.endTime,
      total: hold.total,
      expires: hold.expiresLabel,
      summary: `Court held: ${hold.pitch} on ${hold.dateLabel}, ${hold.startTime}-${hold.endTime}, ${hold.total}, hold ${done.code} until ${hold.expiresLabel}.`,
    };
  }

  /**
   * Make a small element with optional text and class.
   *
   * :param tag: The tag name.
   * :param text: Its text, or "".
   * :param className: Its class, or undefined.
   * :return: The element.
   */
  static element(tag, text, className) {
    const element = document.createElement(tag);
    if (text) {
      element.textContent = text;
    }
    if (className) {
      element.className = className;
    }
    return element;
  }

  /**
   * Make an empty error line for a field.
   *
   * :param name: The field's name.
   * :return: The line, hidden and named after the field.
   */
  static message(name) {
    const line = HoldWindow.element("p", "", "result");
    line.id = `write-error-${name}`;
    line.hidden = true;
    return line;
  }
}
