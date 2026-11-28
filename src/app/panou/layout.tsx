import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Panoul distribuitorului | Olivox",
  robots: { index: false, follow: false, nocache: true },
};

export default function PanouLayout({ children }: { children: React.ReactNode }) {
  return children;
}
