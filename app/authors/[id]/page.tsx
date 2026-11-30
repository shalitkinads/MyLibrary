import Library from '@/components/Library';
export default async function Page({params}:{params:Promise<{id:string}>}){return <Library initialAuthorId={(await params).id}/>;}
