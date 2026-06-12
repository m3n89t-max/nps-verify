import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: '폐가전 회수 검증',
  description: 'NPS × SAP 폐가전 회수여부 교차 검증 시스템',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-gray-50">{children}</body>
    </html>
  )
}
