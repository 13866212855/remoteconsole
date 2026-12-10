import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "校园局域网远程协助控制台",
  description:
    "面向学校机房和局域网设备的授权式远程协助、设备台账、任务编排与审计原型。",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
