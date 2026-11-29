import type { Metadata } from "next";
// Acelasi aspect ca adminul general (bara de sus, file, formularul de intrare).
import "../admin/admin.css";

export const metadata: Metadata = {
  title: "Panoul distribuitorului | Olivox",
  robots: { index: false, follow: false, nocache: true },
};

export default function PanouLayout({ children }: { children: React.ReactNode }) {
  return children;
}
