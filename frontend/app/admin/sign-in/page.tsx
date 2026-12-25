import { Suspense } from "react";
import { apiBase } from "../../../lib/api";
import { AuthCard } from "../../auth-ui";
import LoginForm from "../../login/login-form";

export default function AdminSignInPage() {
  return (
    <AuthCard administrator title="Administrator sign-in" description="Sign in with your verified administrator account and have your authenticator ready.">
      <Suspense fallback={<p className="mt-6 text-sm">Loading sign-in form…</p>}>
        <LoginForm administrator apiUrl={apiBase} />
      </Suspense>
    </AuthCard>
  );
}
