/**
 * localStorage and sessionStorage that never throw. When the browser blocks them (or they are
 * full), values are kept in memory instead, so the shop works until the page is closed.
 */
function safeStorage(kind: "localStorage" | "sessionStorage") {
  const memory = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      if (memory.has(key)) return memory.get(key)!;
      try {
        return window[kind].getItem(key);
      } catch {
        return null;
      }
    },
    /** True when the browser really saved it, so it will survive a reload. */
    setItem(key: string, value: string): boolean {
      try {
        window[kind].setItem(key, value);
        memory.delete(key);
        return true;
      } catch {
        memory.set(key, value);
        return false;
      }
    },
    removeItem(key: string) {
      memory.delete(key);
      try {
        window[kind].removeItem(key);
      } catch {
        // Blocked: there is nothing saved to remove.
      }
    },
    keys(): string[] {
      try {
        return [...new Set([...Object.keys(window[kind]), ...memory.keys()])];
      } catch {
        return [...memory.keys()];
      }
    },
  };
}

export const localStore = safeStorage("localStorage");
export const sessionStore = safeStorage("sessionStorage");
