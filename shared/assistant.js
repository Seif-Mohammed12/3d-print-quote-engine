// Settings for the shop assistant that both the website and the server use.
// Nothing secret belongs here: this file is part of the public site.

/** Change the assistant's name here and nowhere else. */
export const ASSISTANT_NAME = "Layla";
export const ASSISTANT_NAME_AR = "ليلى";

/** Digits only, with country code, as wa.me expects. */
export const WHATSAPP_NUMBER = "201099228486";

export const MAX_MESSAGE_CHARS = 500;
export const MAX_HISTORY_MESSAGES = 10;

export const UNAVAILABLE_MESSAGE = "I can't answer right now. Message us on WhatsApp and we'll help.";

/** A WhatsApp link, optionally with a message for the customer to check and send themselves. */
export function whatsappLink(message) {
  const base = `https://wa.me/${WHATSAPP_NUMBER}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
