import { verify } from "otplib";

export async function verifyTotp(secret: string, token: string, lastAcceptedStep?: number) {
  return verify({ secret, token, epochTolerance: [30, 0], afterTimeStep: lastAcceptedStep });
}
