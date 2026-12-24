import ForgotPasswordForm from "./forgot-password-form";
import { AuthCard } from "../auth-ui";
import { apiBase } from "../../lib/api";

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot your password?" description="Enter your account email. A reset link can only be sent to an address you’ve already verified.">
      <ForgotPasswordForm apiUrl={apiBase} />
    </AuthCard>
  );
}
