"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";

export type Language = "en" | "ml";
const LanguageContext = createContext<{ language: Language; setLanguage: (language: Language) => void }>({ language: "en", setLanguage: () => undefined });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const language = useSyncExternalStore<Language>(subscribe, getLanguage, () => "en");
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  function setLanguage(next: Language) { localStorage.setItem("dep-language", next); document.documentElement.lang = next === "ml" ? "ml" : "en"; window.dispatchEvent(new Event("dep-language-change")); }
  return <LanguageContext.Provider value={{ language, setLanguage }}>{children}</LanguageContext.Provider>;
}

function subscribe(callback: () => void) { window.addEventListener("dep-language-change", callback); return () => window.removeEventListener("dep-language-change", callback); }
function getLanguage(): Language { return localStorage.getItem("dep-language") === "ml" ? "ml" : "en"; }

export function useLanguage() { return useContext(LanguageContext); }

