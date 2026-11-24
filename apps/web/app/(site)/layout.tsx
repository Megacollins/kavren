import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

/** The public website: marketing header and full footer. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">{children}</main>
      <SiteFooter />
    </>
  );
}
