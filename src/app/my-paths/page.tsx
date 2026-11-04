import {redirect} from 'next/navigation';
export default async function MyPathsPage({searchParams}:{searchParams:Promise<{deleted?:string}>}){const {deleted}=await searchParams;redirect(`/library?section=made&type=path${deleted?'&deleted=1':''}`);}
