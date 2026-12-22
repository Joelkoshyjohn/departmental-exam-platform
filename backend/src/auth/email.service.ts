import { Injectable } from "@nestjs/common";
import nodemailer, { Transporter } from "nodemailer";
import { configuredWebOrigin } from "./auth-cookies";

@Injectable()
export class EmailService {
  private transporter?: Transporter;

  async sendVerification(email: string, token: string): Promise<void> {
    const host = process.env.SMTP_HOST ?? "127.0.0.1";
    const port = Number(process.env.SMTP_PORT ?? 1025);
    const secure = process.env.SMTP_SECURE === "true";
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASSWORD;
    const from = process.env.SMTP_FROM ?? "Departmental Exam Platform <no-reply@localhost>";
    const frontendUrl = process.env.FRONTEND_URL ?? configuredWebOrigin();

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("SMTP_PORT must be a valid TCP port");
    }
    const parsedFrontend = new URL(frontendUrl);
    if (parsedFrontend.protocol !== "https:" && process.env.NODE_ENV === "production") {
      throw new Error("FRONTEND_URL must use HTTPS in production");
    }
    if (process.env.NODE_ENV === "production" && (!process.env.SMTP_HOST || !process.env.SMTP_FROM)) {
      throw new Error("SMTP_HOST and SMTP_FROM must be configured in production");
    }
    if (Boolean(user) !== Boolean(pass)) {
      throw new Error("SMTP_USER and SMTP_PASSWORD must be configured together");
    }
    if (parsedFrontend.origin !== configuredWebOrigin()) {
      throw new Error("FRONTEND_URL must use the configured WEB_ORIGIN");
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

    const link = new URL("/verify-email", parsedFrontend);
    link.searchParams.set("token", token);
    await this.transporter.sendMail({
      from,
      to: email,
      subject: "Verify your email address",
      text: `Verify your email address using this link: ${link.toString()}`,
      html: `<p>Verify your email address:</p><p><a href="${link.toString()}">Verify email</a></p>`,
    });
  }
}
