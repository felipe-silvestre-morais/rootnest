import { ButtonLink } from "@/components/ui/button";
export const metadata={title:"Account deleted"};
export default function GoodbyePage(){return <section className="container empty-page"><h1>Your account has been deleted</h1><p>Your private account information and private learning drafts have been removed. You can still explore our published lessons.</p><ButtonLink href="/explore">Back to Explore</ButtonLink></section>;}
