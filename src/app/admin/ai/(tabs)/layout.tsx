import type {ReactNode} from 'react';
import Link from 'next/link';
import {Sparkles} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {AiTabs} from '@/components/ai/ai-tabs';
// The AI pilot's header and tabs: Overview, Requests, Prompts and How it works.
export default async function AiPilotLayout({children}:{children:ReactNode}){
  await requireAdmin();
  return <div className="container studio-page ai-pilot"><header className="studio-title"><div><Link className="text-link" href="/admin/lessons">← Lesson Studio</Link><h1>AI pilot</h1><p>Admin-only lesson and learning path drafts from AI, with every prompt and cost traced. Drafts stay private and need editorial review.</p></div><span className="studio-book"><Sparkles size={42} aria-hidden="true"/></span></header>
    <AiTabs/>{children}</div>;
}
