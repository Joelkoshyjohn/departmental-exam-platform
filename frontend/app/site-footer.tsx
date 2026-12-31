import Link from "next/link";

export default function SiteFooter() {
  return <footer className="site-footer premium-footer mt-auto">
    <div className="site-footer__grid">
      <div className="site-footer__about"><p className="font-semibold">Departmental Exam Preparation Platform</p><p>Independent preparation for departmental examinations. Follow your examination, practise by paper and revisit your results.</p><p className="site-footer__disclaimer">Not affiliated with, endorsed by, or operated by any government examination authority.</p></div>
      <nav aria-label="Explore the platform"><h2>Explore</h2><Link href="/examinations">Examinations</Link><Link href="/subscriptions">Plans and pricing</Link><Link href="/about">About the platform</Link><Link href="/support">Contact and support</Link></nav>
      <nav aria-label="Account links"><h2>Account</h2><Link href="/login">Sign in</Link><Link href="/register">Create an account</Link><Link href="/forgot-password">Reset password</Link><Link href="/admin/sign-in">Administrator sign-in</Link></nav>
      <nav aria-label="Policies"><h2>Policies</h2><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/refund-policy">Refund policy</Link><Link href="/cancellation-policy">Cancellation policy</Link></nav>
    </div>
  </footer>;
}
