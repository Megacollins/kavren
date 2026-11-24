import { PlatformHeader, PlatformTabs, PlatformFooter } from '@/components/platform-nav';

/** The game platform: lobby navigation in place of the marketing header and footer. */
export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PlatformHeader />
      <main id="main" tabIndex={-1} className="outline-none">{children}</main>
      <PlatformFooter />
      <PlatformTabs />
    </>
  );
}
