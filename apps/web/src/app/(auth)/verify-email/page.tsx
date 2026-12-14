import type { Metadata } from "next";
import { VerifyEmail } from "@/features/auth/verify-email";

export const metadata: Metadata = { title: "Verify your email · StellarOS" };

export default function VerifyEmailPage() {
  return <VerifyEmail />;
}
