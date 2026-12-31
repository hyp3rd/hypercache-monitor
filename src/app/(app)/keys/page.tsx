import { Suspense } from "react";
import type { Metadata } from "next";
import { KeysScreen } from "./_components/keys-screen";

export const metadata: Metadata = { title: "Keys" };

export default function KeysPage() {
  return (
    // The screen keeps its filter and selection in the URL.
    <Suspense>
      <KeysScreen />
    </Suspense>
  );
}
