import type { Metadata } from "next";
import Link from "next/link";

// Terms version entrello-copyright-2026-11. Draft wording: needs legal review before launch.
const copyrightTerms = "entrello-copyright-2026-11";
const description = "Who owns Entrello lessons, how families and teachers may use them, and what is not allowed.";

export const metadata: Metadata = {
  title: "Copyright and use",
  description,
  alternates: { canonical: "/copyright" },
  openGraph: { title: "Copyright and use | Entrello", description, type: "website" },
};

export default function CopyrightPage() {
  return <article className="container prose-page legal-page"><span className="section-kicker">Copyright and use</span><h1>Made for your family, owned by Entrello</h1>
    <p className="lead">Entrello lessons are for parents to use at home with their own children, and for teachers to use with their own class, at no extra charge. They are not for commercial use. Everything on Entrello belongs to Entrello unless a parent made it. Please read these terms before you print or share anything.</p>
    <p className="legal-notice">© {new Date().getFullYear()} Entrello. All rights reserved.</p>

    <section aria-labelledby="owns"><h2 id="owns">1. What belongs to Entrello</h2>
      <p>Entrello, or the people who license material to Entrello, owns all rights in everything on Entrello, except what parents made (see section 2). This includes copyright, database rights, design rights and trade marks, wherever in the world they apply. It covers:</p>
      <ul>
        <li>lessons, lesson pages, worksheets, parent guides and answers;</li>
        <li>illustrations and pictures, including pictures made with AI tools by or for Entrello;</li>
        <li>text, activities, learning goals, read-aloud audio, and learning paths made by Entrello;</li>
        <li>the choice and arrangement of the catalogue, and the database behind it;</li>
        <li>the design, layout, watermarks, printed sheets and software of Entrello;</li>
        <li>the name Entrello and its logo.</li>
      </ul>
      <p>Some laws give no copyright to material made by AI. Where that is the case, Entrello’s rights in the arrangement, the database and the printed sheets still apply. Every use of that material is still governed by these terms.</p>
      <p>Lessons that parents submitted under earlier sharing terms (version entrello-contribution-2026-10) became Entrello’s when they were published, as those terms said. They belong to Entrello.</p>
    </section>

    <section aria-labelledby="parents"><h2 id="parents">2. What parents own</h2>
      <p>If you made a lesson yourself, or uploaded lesson pages you made or had permission to use, the copyright in your own pages and words stays with you, or with the person who gave you permission. Only what you made yourself is yours. Everything Entrello adds belongs to Entrello. That includes the Entrello name and watermark, the layout, the printed sheets and previews made from your pages, and any corrections or improvements made by Entrello editors.</p>
      <p><strong>The licence you give Entrello.</strong> When you submit a lesson, you give Entrello a worldwide, royalty-free, perpetual and irrevocable licence. It lets Entrello store, review, copy, adapt, correct, translate, format, publish, display and distribute the lesson, let families print it, and include it in learning paths and in material that promotes Entrello. Entrello may let others do these things on its behalf, and may pass the licence on if Entrello or its business changes hands. The licence is not exclusive, so you may still use your own work elsewhere. Once your lesson is published, the licence continues even if you delete the lesson or your account. If your lesson is never published, the licence ends when you delete it.</p>
      <p><strong>Credit and changes.</strong> As far as the law allows, you agree not to object to edits, corrections or shortening by Entrello editors, or to how Entrello credits you, for example as “Made by a Entrello parent”.</p>
      <p><strong>Your promise.</strong> You confirm that you made everything you submit, or have permission to use all of it in this way. If that turns out not to be true, Entrello may remove the lesson, and you are responsible for any claim that results. Read <Link href="/contribution-terms">Sharing your lessons</Link> for how submission and review work.</p>
      <p>Notes you write in your own learning paths stay yours. If you share a path, you give Entrello the same licence for those notes.</p>
    </section>

    <section aria-labelledby="allowed"><h2 id="allowed">3. How you may use Entrello lessons</h2>
      <p>Entrello gives you a personal, free, non-exclusive, non-transferable and revocable permission to use Entrello lessons as follows:</p>
      <ul>
        <li><strong>Parents and guardians</strong> may view, download and print lessons to teach their own children at home, including home education of their own children.</li>
        <li><strong>Teachers</strong> may use lessons with their own class or group, at no extra charge, and print only as many copies as the pupils in that group need.</li>
        <li><strong>Anyone</strong> may share a link to a lesson page on Entrello.</li>
      </ul>
      <p>Every copy must keep the Entrello name, watermark and credit exactly as they appear. Permission covers only what this section names. Anything else needs Entrello’s written permission first.</p>
    </section>

    <section aria-labelledby="not-allowed"><h2 id="not-allowed">4. What is not allowed</h2>
      <p>Without Entrello’s written permission, you must not, and must not help anyone else to:</p>
      <ul>
        <li>use any Entrello material commercially. That includes selling, renting or licensing it, or using it in any paid tutoring, class, club, camp, course, subscription or app, even when the lesson itself is given away;</li>
        <li>upload, post or share lesson files, pictures or printouts anywhere other than Entrello. That includes websites, social media, marketplaces for teaching resources, shared drives, school learning platforms and messaging groups;</li>
        <li>copy, edit, translate or adapt a lesson to make something new, combine it with other material, or present it as your own work;</li>
        <li>remove, cover or change the watermark, the Entrello name, a creator’s credit or a copyright notice;</li>
        <li>hand out lessons across a whole school, group of schools or organisation, or print more copies than your own children or class need;</li>
        <li>scrape, bulk-download or copy the catalogue or database, or reach Entrello with robots or automated tools;</li>
        <li>use any Entrello material to train, fine-tune, test or prompt an AI or machine-learning system, or to build a dataset;</li>
        <li>show Entrello pages inside another website or app, or use the Entrello name or logo in a way that suggests Entrello supports you.</li>
      </ul>
      <p>Entrello expressly reserves all text and data mining rights in its material. This includes its rights under Article 4(3) of EU Directive 2019/790 and similar laws in other countries.</p>
    </section>

    <section aria-labelledby="permission"><h2 id="permission">5. Asking for permission</h2>
      <p>If you want to use Entrello material in a way these terms don’t allow, for example as a school group, tutor or publisher, ask Entrello first. Permission counts only if Entrello gives it in writing. It covers only the use it names, and Entrello may refuse it or attach conditions.</p>
    </section>

    <section aria-labelledby="breach"><h2 id="breach">6. If these terms are broken</h2>
      <p>If you break these terms, your permission to use Entrello material ends immediately, without notice. You must then stop using the material and destroy every copy you have, printed and digital. Entrello may also remove content, suspend or close accounts, and take legal action. That can include claiming damages and costs and asking a court to stop the use. If Entrello does not act on a breach straight away, it keeps the right to act later.</p>
    </section>

    <section aria-labelledby="report"><h2 id="report">7. If you think Entrello uses your work</h2>
      <p>If you believe something on Entrello copies your work without permission, use <strong>Report a problem</strong> on that lesson’s page. Say what is yours and where it appears. Entrello will look into it and may hide the content while it does.</p>
    </section>

    <section aria-labelledby="law"><h2 id="law">8. Your rights under the law</h2>
      <p>These terms do not take away any right that the law of your country gives you and that cannot be removed by agreement. That includes limited quotation for criticism or review, and your rights as a consumer.</p>
    </section>

    <section aria-labelledby="changes"><h2 id="changes">9. Changes to these terms</h2>
      <p>Entrello may update these terms. The version below shows which terms apply. If you keep using Entrello after a change, you accept the new terms. A licence you gave when you submitted a lesson stays as it was agreed in the terms you accepted then.</p>
    </section>

    <p className="field-help">Terms version {copyrightTerms}. These terms are a draft and will be finalised before public launch, when Entrello’s legal name, address, contact for permissions and governing law will be added.</p>
  </article>;
}
