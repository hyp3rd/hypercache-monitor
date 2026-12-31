import type { Metadata } from "next";
import { MetricsScreen } from "./_components/metrics-screen";

export const metadata: Metadata = { title: "Metrics" };

export default function MetricsPage() {
  return <MetricsScreen />;
}
