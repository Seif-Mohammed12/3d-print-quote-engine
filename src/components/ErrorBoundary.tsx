import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { shouldReloadForNewFiles } from "@/lib/chunk-reload";
import { whatsappLink } from "../../shared/assistant.js";

/** What customers see instead of a blank page. Uses nothing from the app, which may be what broke. */
export function PageError() {
  const [offline, setOffline] = useState(navigator.onLine === false);
  const retry = () => {
    // Reloading while offline would swap this for the browser's own error page.
    if (navigator.onLine === false) setOffline(true);
    else window.location.reload();
  };
  return (
    <main id="main" className="frame flex min-h-screen flex-col justify-center py-20">
      <div className="border border-border p-6" role="alert">
        <h1 className="text-xl font-semibold">This page didn't load.</h1>
        <p className="mt-1 text-muted-foreground">
          {offline
            ? "You look offline. Check your connection, then try again."
            : "Try again, or message us on WhatsApp and we'll help."}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={retry} className="btn-primary">
            Try again
          </button>
          <a href={whatsappLink()} className="btn-secondary" rel="noopener">
            WhatsApp us
          </a>
          <a href="/" className="btn-secondary">
            Home
          </a>
        </div>
      </div>
    </main>
  );
}

type Props = {
  children: ReactNode;
  /** Going to another page clears the error. */
  resetKey?: string;
  /** Shown instead of the message; null hides an optional part, such as the chat. */
  fallback?: ReactNode;
};
type State = { failed: boolean; failedKey?: string | null };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true, failedKey: null };
  }

  static getDerivedStateFromProps(props: Props, state: State): State | null {
    if (!state.failed) return null;
    if (state.failedKey === null) return { failed: true, failedKey: props.resetKey };
    return state.failedKey === props.resetKey ? null : { failed: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Page error", error, info.componentStack);
    if (this.props.fallback === undefined && shouldReloadForNewFiles(error)) window.location.reload();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.fallback === undefined ? <PageError /> : this.props.fallback;
  }
}
