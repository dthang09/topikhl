import type { Metadata } from 'next';
import { Be_Vietnam_Pro, Noto_Sans_KR } from 'next/font/google';
import { AppShell } from '@/components/AppShell';
import { SettingsProvider } from '@/components/SettingsProvider';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  variable: '--font-be-vn',
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const notoSansKR = Noto_Sans_KR({
  variable: '--font-noto-kr',
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'HLFlashTopik — Học Tiếng Hàn thông minh',
  description:
    'HLFlashTopik: Ứng dụng tự học tiếng Hàn từ bảng chữ cái Hangul đến TOPIK theo lộ trình, thẻ ghi nhớ lặp lại ngắt quãng, luyện tập AI và phiếu bài tập PDF.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${beVietnamPro.variable} ${notoSansKR.variable}`}
    >
      <body className="antialiased">
        <SettingsProvider>
          <AppShell>{children}</AppShell>
        </SettingsProvider>
      </body>
    </html>
  );
}
