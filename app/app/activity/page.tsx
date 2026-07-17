import type { Metadata } from "next";
import { ActivityView } from "@/components/product/activity-view";

export const metadata: Metadata = {
  title: "Activity — Solum workspace",
  description: "Review and export participant-scoped ledger events from the Solum closed simulation.",
};

export default function ActivityPage() {
  return <ActivityView />;
}
