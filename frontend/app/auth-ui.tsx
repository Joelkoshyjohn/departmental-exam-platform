"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";

export function AuthCard({ title, description, children, administrator = false }: { title: string; description?: string; children: ReactNode; administrator?: boolean }) {
  return (
    <main className={administrator ? "auth-stage auth-stage--administrator" : "auth-stage"}>
      {!administrator && <aside className="auth-stage__intro" aria-label="About the study platform">
        <p>Departmental Exam Preparation Platform</p>
        <h2>Make room for a better study routine.</h2>
        <div className="auth-stage__steps"><span>Choose your examination</span><span>Practise at your pace</span><span>Return to what needs work</span></div>
      </aside>}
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
