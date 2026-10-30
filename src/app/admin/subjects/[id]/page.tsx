import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireAdmin} from '@/server/authoring/http';
import {adminSubject} from '@/server/subjects/service';
import {getPool} from '@/server/db/client';
import {SubjectManager} from '@/components/subjects/subject-admin';
import {SubjectArt} from '@/components/discovery-choices';
export const metadata={title:'Manage subject',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function ManageSubjectPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{added?:string}>}){
  const {id}=await params;if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(id))notFound();
  const actor=await requireAdmin(),data=await adminSubject(getPool(),actor.id,id);if(!data)notFound();
  const {subject}=data,{added}=await searchParams;
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin/subjects">← Subjects</Link><h1>{subject.name}</h1>
    <p>{subject.published?`${subject.published} published ${subject.published===1?'lesson':'lessons'}`:'Not in Explore yet: it appears once it has a published lesson.'}{subject.published>0&&<> · <Link className="text-link" href={`/explore?subject=${subject.id}`}>See in Explore</Link></>}</p></div>
    <span className="subject-manager-art" aria-hidden="true"><SubjectArt subject={subject.icon}/></span></header>
    {added&&<p role="status" className="form-notice">{subject.name} is added. Add more topics or change the illustration here.</p>}
    <SubjectManager subject={subject}/></div>;
}
