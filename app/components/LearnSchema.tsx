
import { breadcrumbNode, jsonLdScript, ORG_ID, SITE_URL } from '../../lib/seo-schema';
export default function LearnSchema({title,description,path}:{title:string;description:string;path:string}){
 const graph={'@context':'https://schema.org','@graph':[
  {'@type':'Article',headline:title.replace(/ \| Findle$/,''),description,url:`${SITE_URL}${path}`,mainEntityOfPage:`${SITE_URL}${path}`,publisher:{'@id':ORG_ID},image:`${SITE_URL}/og-share.jpg`},
  breadcrumbNode([{name:'Findle',path:'/'},{name:'Learn',path:'/learn'},{name:title.replace(/ \| Findle$/,''),path}]),
 ]};
 return <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLdScript(graph)}} />;
}
