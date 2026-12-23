import { Injectable } from "@nestjs/common";
import nodemailer, { Transporter } from "nodemailer";
import { configuredWebOrigin } from "./auth-cookies";

@Injectable()
export class EmailService {
  private transporter?: Transporter;

  async sendVerification(email: string, token: string): Promise<void> {
    const link = this.frontendLink("/verify-email", token);
    await this.sendMail(
      email,
      "Verify your email address",
      `Verify your email address using this link: ${link}`,
      `<p>Verify your email address:</p><p><a href="${link}">Verify email</a></p>`,
    );
  }

  async sendPasswordReset(email: string, token: string): Promise<void> {
    const link = this.frontendLink("/reset-password", token);
    await this.sendMail(
      email,
      "Reset your password",
      `Reset your password using this link: ${link}`,
      `<p>Use this link to reset your password:</p><p><a href="${link}">Reset password</a></p>`,
    );
  }

  async sendPasswordChanged(email: string): Promise<void> {
    await this.sendMail(
      email,
      "Your password was changed",
      "Your Departmental Exam Platform password was changed. If you did not make this change, contact support.",
      "<p>Your Departmental Exam Platform password was changed.</p><p>If you did not make this change, contact support.</p>",
    );
  }

  async sendBillingNotification(email: string, subject: string, message: string): Promise<void> {
    await this.sendMail(email, subject, message, `<p>${message.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</p>`);
  }

  async sendQuestionReportNotice(email: string, reportId: string, reason: string): Promise<void> {
    const origin = process.env.FRONTEND_URL ?? configuredWebOrigin();
    const base = new URL(origin);
    if (base.origin !== configuredWebOrigin() || process.env.NODE_ENV === "production" && base.protocol !== "https:") throw new Error("Report notification URL must match the configured secure frontend origin");
    const url = new URL(`/admin/question-bank/reports/${encodeURIComponent(reportId)}`, base).toString();
    await this.sendMail(email, "New question error report", `A customer submitted a question report (${reason}). Review it in the administrator console: ${url}`, `<p>A customer submitted a question report (${reason}).</p><p><a href="${url}">Review report</a></p>`);
  }

  private frontendLink(path: string, token: string): string {
    const frontendUrl = process.env.FRONTEND_URL ?? configuredWebOrigin();
    const parsed = new URL(frontendUrl);
    if (parsed.protocol !== "https:" && process.env.NODE_ENV === "production") {
      throw new Error("FRONTEND_URL must use HTTPS in production");
    }
    if (parsed.origin !== configuredWebOrigin()) {
      throw new Error("FRONTEND_URL must use the configured WEB_ORIGIN");
    }
    const link = new URL(path, parsed);
    link.searchParams.set("token", token);
    return link.toString();
  }

  private async sendMail(to: string, subject: string, text: string, html: string): Promise<void> {
    const host = process.env.SMTP_HOST ?? "127.0.0.1";
    const port = Number(process.env.SMTP_PORT ?? 1025);
    const secure = process.env.SMTP_SECURE === "true";
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASSWORD;
    const from = process.env.SMTP_FROM ?? "Departmental Exam Platform <no-reply@localhost>";

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("SMTP_PORT must be a valid TCP port");
    }
    if (process.env.NODE_ENV === "production" && (!process.env.SMTP_HOST || !process.env.SMTP_FROM)) {
      throw new Error("SMTP_HOST and SMTP_FROM must be configured in production");
    }
    if (Boolean(user) !== Boolean(pass)) {
      throw new Error("SMTP_USER and SMTP_PASSWORD must be configured together");
    }

    this.transporter ??= nodemailer.createTransport({
      host,
      port,
      secure,
      ...(user && pass ? { auth: { user, pass } } : {}),
      connectionTimeout: 2_000,
      greetingTimeout: 2_000,
      socketTimeout: 5_000,
    });

    await this.transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });
  }
}
