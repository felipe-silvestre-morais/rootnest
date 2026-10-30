// JSON-LD for search engines. "<" is escaped so content can never close the script element.
export function StructuredData({data}:{data:Record<string,unknown>}){
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(data).replace(/</g,'\u003c')}}/>;
}
