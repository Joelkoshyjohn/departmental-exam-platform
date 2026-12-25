"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";

export function AuthCard({ title, description, children, administrator = false }: { title: string; description?: string; children: ReactNode; administrator?: boolean }) {
  return (
    <main className={administrator ? "auth-stage auth-stage--administrator" : "auth-stage"}>
      <section className="auth-card">
        <h1>{title}</h1>
        {description && <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>}
        {children}
      </section>
    </main>
  );
}

export function PasswordField({ label = "Password", hint, ...props }: Omit<ComponentProps<"input">, "id" | "type"> & { label?: string; hint?: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label className="text-sm font-semibold" htmlFor={id}>{label}</label>
      <div className="password-field">
        <input {...props} aria-describedby={hint ? `${id}-hint` : undefined} id={id} type={visible ? "text" : "password"} />
        <button aria-controls={id} onClick={() => setVisible(value => !value)} type="button">{visible ? "Hide" : "Show"}<span className="sr-only"> {label.toLowerCase()}</span></button>
      </div>
      {hint && <p className="mt-1 text-xs text-slate-600" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
