import type { Metadata } from 'next';
import { Be_Vietnam_Pro, Noto_Sans_KR } from 'next/font/google';
import { AppShell } from '@/components/AppShell';
import { SettingsProvider } from '@/components/SettingsProvider';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  variable: '--font-vi',
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const notoSansKR = Noto_Sans_KR({
  variable: '--font-kr',
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Học Tiếng Hàn — Lộ trình TOPIK I',
  description:
    'Ứng dụng tự học tiếng Hàn từ bảng chữ cái Hangul đến TOPIK I theo lộ trình, thẻ ghi nhớ lặp lại ngắt quãng và luyện tập tương tác.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body
        className={`${beVietnamPro.variable} ${notoSansKR.variable} antialiased`}
      >
        <SettingsProvider>
          <AppShell>{children}</AppShell>
        </SettingsProvider>
      </body>
    </html>
  );
}
