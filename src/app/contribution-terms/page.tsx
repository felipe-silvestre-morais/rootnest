import Link from 'next/link';
export const metadata={title:'Sharing your lessons'};
// Terms version entrello-contribution-2026-11. Draft wording: needs legal review before launch.
// 2026-10 transferred all rights to Entrello on publication; from 2026-11 parents keep copyright and license it.
export default function ContributionTermsPage(){
  return <article className="container prose-page"><span className="section-kicker">Sharing your lessons</span><h1>Making lessons for every family</h1>
    <p className="lead">You can make a lesson, submit it, and a Entrello editor will review it. Here is what that means, in plain words.</p>
    <section><h2>Before you submit</h2><p>You confirm that you made the pages, or have permission to use every image and every word in them. Pages must not show real children, private information, real people&apos;s photos, brands or logos.</p></section>
    <section><h2>Review</h2><p>An editor checks your lesson against the same checklist we use for our own: facts, age fit, safety and inclusion, rights, and printing. They may publish it, ask for changes or explain why it can&apos;t be accepted. You will see their decision and reason on <Link href="/my-lessons">My lessons</Link>.</p></section>
    <section><h2>You keep the copyright; Entrello gets a licence</h2><p>The copyright in the pages and words you made stays with you. When you submit a lesson, you give Entrello a worldwide, royalty-free, perpetual and irrevocable licence to use it. Entrello can keep it available, correct or improve it, include it in learning paths and let families print it, even if you later delete your account. Until it is published, only you and Entrello administrators can see a draft. You can delete it at any time, and the licence then ends. The full licence, and what stays Entrello’s, is in <Link href="/copyright">Copyright and use</Link>.</p>
      <p>Lessons published under the earlier terms (version entrello-contribution-2026-10) belong to Entrello, as those terms said.</p></section>
    <section><h2>Credit</h2><p>If you choose a public creator name in your account, your published lessons and shared paths show “Made by” that name and link to your creator page. Otherwise they show “Made by a Entrello parent”. Your account name and email address are never shown.</p></section>
    <section><h2>Changes and removal</h2><p>Once published, a lesson is changed only by Entrello editors. To make a new version yourself, duplicate it as a new lesson and submit that; it is reviewed again. Entrello may withdraw any lesson, for example after a report. If you see a problem with a published lesson, use <strong>Report a problem</strong> on its page.</p></section>
    <p className="field-help">Terms version entrello-contribution-2026-11. These terms are a draft and will be finalised before public launch.</p>
  </article>;
}
