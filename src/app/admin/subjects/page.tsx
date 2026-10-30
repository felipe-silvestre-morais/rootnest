import Link from 'next/link';
import {Shapes} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {adminSubjects} from '@/server/subjects/service';
import {getPool} from '@/server/db/client';
import {SubjectsOverview} from '@/components/subjects/subject-admin';
export const metadata={title:'Subjects',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function AdminSubjectsPage(){
  const actor=await requireAdmin(),{subjects,suggestions}=await adminSubjects(getPool(),actor.id);
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>Subjects</h1><p>Decide what parents suggest, and open a subject to manage its topics and illustration.</p></div><span className="studio-book"><Shapes size={40} aria-hidden="true"/></span></header>
    <SubjectsOverview subjects={subjects} suggestions={suggestions}/></div>;
}
