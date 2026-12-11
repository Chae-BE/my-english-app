import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "My English Studio",
  description: "나만의 스마트 영어회화 복습 & 스피킹 앱",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-slate-50 text-slate-900 pb-20">{children}</body>
    </html>
  );
}
