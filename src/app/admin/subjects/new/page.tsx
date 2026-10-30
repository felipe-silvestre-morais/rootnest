import Link from 'next/link';
import {requireAdmin} from '@/server/authoring/http';
import {adminSubjects} from '@/server/subjects/service';
import {getPool} from '@/server/db/client';
import {NewSubjectForm} from '@/components/subjects/subject-admin';
export const metadata={title:'Add a subject',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function NewSubjectPage({searchParams}:{searchParams:Promise<{suggestion?:string}>}){
  const actor=await requireAdmin(),{suggestion:id}=await searchParams;
  const suggestion=id?(await adminSubjects(getPool(),actor.id)).suggestions.find(item=>item.id===id&&item.status==='open')??null:null;
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin/subjects">← Subjects</Link><h1>Add a subject</h1><p>A subject appears in Explore once it has a published lesson.</p></div></header>
    <NewSubjectForm suggestion={suggestion}/></div>;
}
