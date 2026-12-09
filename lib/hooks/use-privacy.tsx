"use client";

import { createContext, useContext, useEffect, useState } from "react";

interface PrivacyContextValue {
  isPrivate: boolean;
  toggle: () => void;
}

const PrivacyContext = createContext<PrivacyContextValue>({ isPrivate: false, toggle: () => {} });

const STORAGE_KEY = "jarvis.privacy";

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [isPrivate, setIsPrivate] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "1") setIsPrivate(true);
  }, []);

  function toggle() {
    setIsPrivate((p) => {
      const next = !p;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  }

  return <PrivacyContext.Provider value={{ isPrivate, toggle }}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy() {
  return useContext(PrivacyContext);
}
