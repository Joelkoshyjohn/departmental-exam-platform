import { Suspense } from "react";
import LoginForm from "./login-form";
import { AuthCard } from "../auth-ui";
import { apiBase } from "../../lib/api";

export default function LoginPage() {
  return (
    <AuthCard title="Sign in" description="Use the email and password you chose when you created your account.">
        <Suspense fallback={<p className="mt-6 text-sm text-slate-600">Loading sign-in form…</p>}>
          <LoginForm apiUrl={apiBase} />
        </Suspense>
    </AuthCard>
  );
}
