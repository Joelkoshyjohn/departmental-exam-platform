import { Suspense } from "react";
import ResetPasswordForm from "./reset-password-form";
import { AuthCard } from "../auth-ui";
import { apiBase } from "../../lib/api";

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" description="Customers can use 8 or more characters. You’ll sign in again after resetting it.">
        <Suspense fallback={<p className="mt-6 text-sm text-slate-600">Loading reset form…</p>}>
          <ResetPasswordForm apiUrl={apiBase} />
        </Suspense>
    </AuthCard>
  );
}
