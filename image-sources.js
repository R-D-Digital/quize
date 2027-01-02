'use strict';
// Bildquellen im MCP: nur festgelegte API-Endpunkte. Ein Suchindex ist kein Lizenznachweis.
const commons = require('./commons');
const MET = 'https://collectionapi.metmuseum.org/public/collection/v1/';
const CHI = 'https://api.artic.edu/api/v1/artworks';
const CMA='https://openaccess-api.clevelandart.org/api/artworks/';
const OV = 'https://api.openverse.org/v1/images/';
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const fields = 'id,title,artist_title,image_id,is_public_domain,copyright_notice,date_display';
const providers = ['commons','met','artic','cleveland','openverse'];
const text = (value,n=180) => commons.stripHtml(value).replace(/[\[\]<>]/g,'').replace(/ \/ /g,'/').slice(0,n).trim();
const safePreview = url => /^https:\/\/(?:openaccess-cdn\.clevelandart\.org|upload\.wikimedia\.org|images\.metmuseum\.org|www\.artic\.edu)\//i.test(url);
async function get(url, params) {
  const r = await fetch(url+(params?'?'+new URLSearchParams(params):''),{headers:commons.UA,signal:AbortSignal.timeout(6500),redirect:'error'});
  if (!r.ok) throw Error('HTTP '+r.status);
  return r.json();
}
function reference(url) {
  const file=commons.fileOf(url);
  if(file)return ['commons',file];
  const c=/^https:\/\/(?:www\.)?clevelandart\.org\/art\/([\w.-]+)#quize-(\d+)$/i.exec(url);
  if(c)return ['cleveland',Number(c[2])];
  const m=/^https:\/\/(?:www\.)?(metmuseum\.org\/art\/collection\/search|artic\.edu\/artworks)\/([1-9]\d{0,9})(?:[/?#].*)?$/i.exec(url);
  if(m)return [m[1].startsWith('met')?'met':'artic',Number(m[2])];
  return null;
}
function commonsHit(p) {
  const ii=p?.imageinfo?.[0],md=ii?.extmetadata;
  if(!md || !/^image\/(jpeg|png|svg\+xml|webp|gif)$/.test(ii.mime))return null;
  if(ii.mime!=='image/svg+xml' && !(Math.max(ii.width,ii.height)>=500))return null;
  const lic=text(md.LicenseShortName?.value),link=String(md.LicenseUrl?.value||'').replace(/^\/\//,'https://');
  const free=/^(cc0(?: 1\.0)?|public domain)$/i.test(lic);
  const by=/^CC (BY(?:-SA)?) (1\.0|2\.0|2\.5|3\.0|4\.0)$/i.exec(lic);
  const artist=text(md.Artist?.value,301);
  if(md.Restrictions?.value || (!free&&!by))return null;
  if(by && (!artist || artist.length>300 || /^(unknown|unbekannt|anonymous|n\/a)$/i.test(artist) ||
    !/^https?:\/\/creativecommons\.org\/licenses\//i.test(link) ||
    link.toLowerCase().replace(/^http:/,'https:').replace(/\/$/,'')!=='https://creativecommons.org/licenses/'+by[1].toLowerCase()+'/'+by[2]))return null;
  if(free && (String(md.AttributionRequired?.value)==='true' || (link && !/^https?:\/\/creativecommons\.org\/publicdomain\/(zero|mark)\/1\.0\/?$/i.test(link))))return null;
  if(free && link && /^cc0/i.test(lic)!==link.includes('/zero/'))return null;
  const file=String(p.title||'').replace(/^File:/,'');
  if(!file || file.length>255)return null;
  const imageUrl='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file.replace(/ /g,'_')).replace(/%2C/g,',');
  const credit=commons.credits(file,/^cc0/i.test(lic)?{...md,LicenseUrl:{value:CC0}}:md);
  return {file,imageUrl,...credit,source:'Wikimedia Commons',license:lic,attribution:!free,
    kind:ii.mime==='image/svg+xml'?'Zeichnung':'Foto/Abbildung',size:ii.width+'×'+ii.height,
    description:text(md.ImageDescription?.value||md.ObjectName?.value,220),thumb:ii.thumburl||ii.url};
}
async function wiki(query) {
  const data=await get(commons.API,{action:'query',format:'json',formatversion:2,uselang:'de',prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:480,
    iiextmetadatalanguage:'de',iiextmetadatafilter:commons.FIELDS+'|Restrictions',...query});
  if(data.error)throw Error(data.error.code);
  return Object.values(data.query?.pages||{}).sort((a,b)=>a.index-b.index).map(commonsHit).filter(Boolean);
}
function museum(kind, item) {
  if(kind==='cleveland'){
    const img=item?.images?.web,title=text(item?.title);
    if(item?.share_license_status!=='CC0'||!title||!Number.isSafeInteger(item.id)||!/^https:\/\/(?:www\.)?clevelandart\.org\/art\/[\w.-]+$/.test(item.url)||
      !/^https:\/\/openaccess-cdn\.clevelandart\.org\/[\w./-]+\.jpg$/i.test(img?.url)||!(Number(img.filesize)<=8388608))return null;
    const source='Cleveland Museum of Art',artist=text(item.creators?.map(c=>c.description).filter(Boolean).join(', '));
    return {source,file:title,imageUrl:item.url+'#quize-'+item.id,creditTitle:'['+title+']('+item.url+')',credit:[artist,'[CC0 1.0]('+CC0+')',source].filter(Boolean).join(' · '),
      download:img.url,thumb:img.url,license:'CC0 1.0',attribution:false,kind:'Foto/Abbildung',size:img.width+'×'+img.height,description:text(item.creation_date)};
  }
  const met=kind==='met', id=met?item?.objectID:item?.id;
  if(!Number.isSafeInteger(id)||id<1||!(met?item.isPublicDomain===true:item.is_public_domain===true))return null;
  if((met?item.rightsAndReproduction:item.copyright_notice)?.trim())return null;
  const title=text(item.title),artist=text(met?item.artistDisplayName:item.artist_title);
  if(!title)return null;
  const source=met?'The Metropolitan Museum of Art':'Art Institute of Chicago';
  const imageUrl=(met?'https://www.metmuseum.org/art/collection/search/':'https://www.artic.edu/artworks/')+id;
  if(!met && !/^[a-f0-9-]{32,40}$/i.test(item.image_id))return null;
  const iiif='https://www.artic.edu/iiif/2/'+item.image_id+'/full/';
  const download=met?item.primaryImageSmall:iiif+'843,/0/default.jpg';
  if(met && !/^https:\/\/images\.metmuseum\.org\/[^?#]+\.jpe?g$/i.test(download))return null;
  const license=met?'CC0 1.0':'Public Domain';
  const credit=[artist,met?'[CC0 1.0]('+CC0+')':license,source].filter(Boolean).join(' · ');
  return {source,file:title,license,credit,creditTitle:'['+title+']('+imageUrl+')',imageUrl,download,
    attribution:false,kind:'Foto/Abbildung',size:met?'JPEG':'IIIF 843 px',description:[artist,text(met?item.objectDate:item.date_display)].filter(Boolean).join(', '),
    thumb:met?download:iiif+'400,/0/default.jpg'};
}
async function verify([kind,id]) {
  if(kind==='commons')return (await wiki({titles:'File:'+id})).find(x=>commons.fileOf(x.imageUrl)===id)||null;
  const item=kind==='met'?await get(MET+'objects/'+id):kind==='cleveland'?(await get(CMA+id)).data:(await get(CHI+'/'+id,{fields})).data;
  if((kind==='met'?item?.objectID:item?.id)!==id)return null;
  return museum(kind,item);
}
async function details(list,fn) {
  const found=await Promise.allSettled(list.map(fn));
  if(found.length && found.every(x=>x.status==='rejected'))throw Error('Metadaten nicht abrufbar');
  return found.map(x=>x.value).filter(Boolean);
}
async function query(kind,suche,art,n){
  if(kind==='commons')return wiki({generator:'search',gsrnamespace:6,gsrlimit:24,gsrsearch:suche+(art==='foto'?' filetype:bitmap':art==='zeichnung'?' filetype:drawing':'')});
  if(kind==='artic'){
    const data=await get(CHI+'/search',{q:suche,'query[term][is_public_domain]':true,limit:24,fields});
    const candidates=data.data.map(x=>museum(kind,x)).filter(Boolean).slice(0,Math.min(n,4));
    return details(candidates,async x=>{
      const r=await fetch(x.download,{method:'HEAD',headers:commons.UA,redirect:'error',signal:AbortSignal.timeout(4500)});
      if(!r.ok||!r.headers.get('content-type')?.startsWith('image/')||Number(r.headers.get('content-length'))>8388608)throw Error('Bild nicht verfügbar');
      return x;
    });
  }
  if(kind==='cleveland'){
    const data=await get(CMA,{q:suche,cc0:1,has_image:1,limit:12});
    return data.data.map(x=>museum(kind,x)).filter(Boolean);
  }
  if(kind==='met'){
    const ids=(await get('https://collectionapi.metmuseum.org/public/collection/v1.1/search',{hasImages:true,q:suche,limit:Math.min(n+2,7)})).objectIDs||[];
    return details(ids.filter(Number.isSafeInteger).slice(0,Math.min(n+2,7)),id=>verify([kind,id]));
  }
  const {results}=await get(OV,{q:suche,license:'cc0,pdm,by',source:art==='zeichnung'?'wikimedia':'wikimedia,met',page_size:20});
  const candidates=results.map(x=>[x,reference(x.foreign_landing_url)||reference(x.url)]).filter(([x,ref])=>ref && x.mature===false && ['cc0','pdm','by'].includes(x.license));
  return details(candidates.slice(0,Math.min(n+1,5)),async ([x,ref])=>{
    const hit=await verify(ref);
    if(!hit || (art==='foto'&&hit.kind==='Zeichnung'))return null;
    const lic=x.license==='by'?'CC BY '+x.license_version:x.license==='pdm'?'Public Domain':'CC0';
    if(hit.license.replace(/^CC0 1\.0$/i,'CC0')!==lic)return null;
    return {...hit,via:'Openverse'};
  });
}
async function search({suche,art,anzahl,quelle='alle'}){
  const keys=providers.filter(k=>(quelle==='alle'||k===quelle)&&(art!=='zeichnung'||k==='commons'||k==='openverse'));
  const settled=await Promise.allSettled(keys.map(k=>query(k,suche.slice(0,200),art,anzahl)));
  const unavailable=keys.filter((k,i)=>settled[i].status==='rejected');
  if(keys.length && unavailable.length===keys.length)throw Error('Quellen nicht erreichbar: '+unavailable.join(', '));
  const results=[],seen=new Set();
  for(let i=0;i<24&&results.length<anzahl;i++)for(const r of settled){
    const hit=r.value?.[i];
    if(!hit||seen.has(hit.imageUrl)||art==='zeichnung'&&hit.kind!=='Zeichnung')continue;
    seen.add(hit.imageUrl);
    const {download,...entry}=hit;
    results.push(entry);
    if(results.length===anzahl)break;
  }
  return {results,unavailable};
}
module.exports={providers,reference,verify,search,safePreview};

