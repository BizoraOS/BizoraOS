import type { Metadata } from "next";
import { PayPage } from "@/features/pay/pay-page";

export const metadata: Metadata = {
  title: "Pay invoice · StellarOS",
  // Payment links are capabilities: keep them out of search engines.
  robots: { index: false, follow: false },
};

export default async function Page({
  params,
}: {
  params: Promise<{ publicLinkId: string }>;
}) {
  const { publicLinkId } = await params;
  return <PayPage publicLinkId={publicLinkId} />;
}
