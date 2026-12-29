import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { RotateCcw, SendHorizontal, X } from "lucide-react";
import { Link } from "react-router-dom";
import { ASSISTANT_NAME, MAX_MESSAGE_CHARS, whatsappLink } from "../../../shared/assistant.js";
import { formatEGP } from "@/lib/catalog-format";
import { ChatError, sendChatMessage, textDirection, type ChatMessage, type ChatProduct } from "@/lib/chat";
import LayersIcon from "./LayersIcon";

const GREETING = `Hi, I'm ${ASSISTANT_NAME}, 3D Print It's AI assistant. What are you looking for?`;
const STARTERS = ["Something for my desk", "A gift under 300 EGP", "I want a custom print"];
const COUNTER_FROM = MAX_MESSAGE_CHARS - 100;
const PHONE = "(max-width: 767px)";

function ProductCard({ product, onOpen }: { product: ChatProduct; onOpen: () => void }) {
  const [broken, setBroken] = useState(false);
  return (
    <Link
      to={`/products/${encodeURIComponent(product.slug)}`}
      onClick={onOpen}
      className="group flex min-h-16 items-center gap-3 p-2 transition-colors hover:bg-accent"
    >
      {product.image && !broken ? (
        <img
          src={product.image}
          alt=""
          width={72}
          height={54}
          loading="lazy"
          onError={() => setBroken(true)}
          className="h-[54px] w-[72px] shrink-0 object-cover"
        />
      ) : (
        <span className="grid h-[54px] w-[72px] shrink-0 place-items-center bg-secondary text-muted-foreground">
          <LayersIcon />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold group-hover:underline" dir="auto">
          {product.name}
        </span>
        <span className="block text-sm text-muted-foreground">{formatEGP(product.price)}</span>
      </span>
    </Link>
  );
}

function Message({ message, onOpenProduct }: { message: ChatMessage; onOpenProduct: () => void }) {
  const mine = message.role === "user";
  const showWhatsApp = message.failed || Boolean(message.handoff);
  return (
    <div className={mine ? "flex justify-end" : ""}>
      <span className="sr-only">{mine ? "You:" : `${ASSISTANT_NAME}:`}</span>
      {/* Plain text on purpose: replies are never treated as HTML. */}
      <p
        dir={textDirection(message.content)}
        className={`whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere] ${mine ? "max-w-[85%] bg-secondary px-3 py-2" : ""}`}
      >
        {message.content}
      </p>
      {message.products?.length ? (
        <div className="ruled mt-3 border border-border">
          {message.products.map((product) => (
            <ProductCard key={product.slug} product={product} onOpen={onOpenProduct} />
          ))}
        </div>
      ) : null}
      {showWhatsApp ? (
        <a
          href={whatsappLink(message.handoff)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary mt-3 min-h-11 px-4 text-[15px]"
        >
          {message.handoff ? "Continue on WhatsApp" : "Message us on WhatsApp"}
        </a>
      ) : null}
    </div>
  );
}

export default function ChatWidget({ hidden, onDisabled }: { hidden: boolean; onDisabled: () => void }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [tucked, setTucked] = useState(false);

  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const wasOpen = useRef(false);

  const visible = open && !hidden;

  useEffect(() => () => requestRef.current?.abort(), []);

  // A page where the assistant is hidden also closes it, so it doesn't pop back open later.
  useEffect(() => {
    if (hidden) {
      wasOpen.current = false;
      setOpen(false);
    }
  }, [hidden]);

  // Focus goes into the panel on open and back to the button on close. On touch screens it goes
  // to the panel rather than the input, so the keyboard doesn't cover the greeting.
  useEffect(() => {
    if (visible) {
      wasOpen.current = true;
      const touch = window.matchMedia("(pointer: coarse)").matches;
      (touch ? panelRef.current : inputRef.current)?.focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      launcherRef.current?.focus();
    }
  }, [visible]);

  // The button steps aside while you scroll down, so it never sits on what you're reading
  // or reaching for, and comes back as soon as you scroll up.
  useEffect(() => {
    if (open || hidden) return;
    let last = window.scrollY;
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      if (Math.abs(y - last) < 8) return;
      setTucked(y > last && y > 80);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      setTucked(false);
    };
  }, [open, hidden]);

  // Phones: fill the part of the screen the keyboard leaves free, and hold the page still.
  useEffect(() => {
    if (!visible || !window.matchMedia(PHONE).matches) return;
    const panel = panelRef.current;
    const viewport = window.visualViewport;
    const fit = () => {
      if (!panel || !viewport) return;
      panel.style.height = `${viewport.height}px`;
      panel.style.top = `${viewport.offsetTop}px`;
      if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      document.body.style.overflow = overflow;
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      panel?.style.removeProperty("height");
      panel?.style.removeProperty("top");
    };
  }, [visible]);

  useEffect(() => {
    if (visible && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, sending, visible]);

  const add = useCallback((message: Omit<ChatMessage, "id">) => {
    setMessages((current) => [...current, { ...message, id: nextId.current++ }]);
  }, []);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || sending) return;
    const request = new AbortController();
    requestRef.current = request;
    const previous = messages;
    add({ role: "user", content });
    setDraft("");
    setSending(true);
    try {
      const answer = await sendChatMessage(content, previous, request.signal);
      if (request.signal.aborted) return;
      add({ role: "assistant", content: answer.reply, products: answer.products, handoff: answer.handoff });
    } catch (err) {
      if (request.signal.aborted) return;
      const error = err as ChatError;
      if (error.disabled) return onDisabled();
      add({ role: "assistant", content: error.message, failed: true });
    }
    setSending(false);
  };

  const startOver = () => {
    requestRef.current?.abort();
    setMessages([]);
    setDraft("");
    setSending(false);
    (inputRef.current ?? panelRef.current)?.focus();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft);
    }
  };

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
      return;
    }
    // On phones the panel covers the page, so Tab stays inside it.
    if (event.key !== "Tab" || !window.matchMedia(PHONE).matches) return;
    const items = panelRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), textarea");
    if (!items?.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onOpenProduct = () => {
    // The panel covers the whole phone screen, so step aside for the product page.
    if (window.matchMedia(PHONE).matches) {
      wasOpen.current = false;
      setOpen(false);
    }
  };

  if (hidden) return null;

  if (!open) {
    return (
      <button
        ref={launcherRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Chat with ${ASSISTANT_NAME}, AI assistant`}
        className={`chat-launcher fixed right-4 z-30 inline-flex h-14 min-w-14 items-center justify-center gap-2.5 border border-rule bg-card text-[15px] font-semibold text-foreground transition-colors hover:border-foreground md:right-6 md:h-12 md:px-4 ${tucked ? "pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100" : ""}`}
      >
        <LayersIcon />
        <span className="hidden md:inline">Ask {ASSISTANT_NAME}</span>
      </button>
    );
  }

  const iconButton =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-labelledby="chat-title"
      tabIndex={-1}
      onKeyDown={onPanelKeyDown}
      className="fixed inset-x-0 top-0 z-[80] flex h-[100dvh] flex-col bg-card text-foreground outline-none focus-visible:outline-none md:inset-x-auto md:bottom-6 md:right-6 md:top-auto md:h-[min(620px,calc(100dvh-6.5rem))] md:w-[400px] md:border md:border-rule"
    >
      <header className="flex items-center gap-1 border-b border-border py-1.5 pl-4 pr-1.5">
        <LayersIcon className="mr-2 h-5 w-5 shrink-0" />
        <h2 id="chat-title" className="min-w-0 flex-1 text-[15px] font-semibold leading-tight tracking-normal">
          {ASSISTANT_NAME}, AI assistant
        </h2>
        <a
          href={whatsappLink()}
          target="_blank"
          rel="noopener noreferrer"
          className="link-quiet inline-flex min-h-11 items-center px-2 text-sm"
        >
          WhatsApp
        </a>
        <button type="button" onClick={startOver} aria-label="Start over" title="Start over" className={iconButton}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" title="Close" className={iconButton}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4"
      >
        <p className="text-[15px] leading-relaxed">{GREETING}</p>
        {messages.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            {STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                onClick={() => send(starter)}
                className="min-h-11 border border-rule px-3 text-left text-[15px] transition-colors hover:border-foreground"
              >
                {starter}
              </button>
            ))}
          </div>
        ) : null}
        {messages.map((message) => (
          <Message key={message.id} message={message} onOpenProduct={onOpenProduct} />
        ))}
        {sending ? <p className="text-sm text-muted-foreground">{ASSISTANT_NAME} is answering…</p> : null}
      </div>

      <form onSubmit={onSubmit} className="border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-end gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Your message
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            rows={2}
            dir={draft ? textDirection(draft) : "auto"}
            value={draft}
            maxLength={MAX_MESSAGE_CHARS}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Type your message"
            aria-describedby="chat-note"
            className="min-h-12 flex-1 resize-none border border-input bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none"
          />
          <button type="submit" disabled={sending || !draft.trim()} aria-label="Send" className="btn-primary w-12 shrink-0 px-0">
            <SendHorizontal className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {draft.length >= COUNTER_FROM ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {draft.length} of {MAX_MESSAGE_CHARS} characters
          </p>
        ) : null}
        <p id="chat-note" className="mt-2 text-xs text-muted-foreground">
          AI assistant. It can make mistakes. Please don't share personal details here.
        </p>
      </form>
    </div>
  );
}
