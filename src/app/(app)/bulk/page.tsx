import type { Metadata } from "next";
import { BulkScreen } from "./_components/bulk-screen";

export const metadata: Metadata = { title: "Bulk" };

export default function BulkPage() {
  return <BulkScreen />;
}
