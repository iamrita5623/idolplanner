// Pure normalization and search for Ministry of Culture activity feeds.
export function searchTaiwan(feeds, query, year='', limit=20) {
 const norm=v=>String(v??'').normalize('NFKC').toLowerCase().trim();
 const aliases=[['蔡依林','Jolin Tsai','Jolin'],['周杰倫','Jay Chou'],['五月天','Mayday'],['張惠妹','A-Mei','阿妹'],['林俊傑','JJ Lin'],['田馥甄','Hebe Tien'],['防彈少年團','BTS','방탄소년단'],['少女時代','Girls’ Generation',"Girls' Generation",'SNSD','소녀시대'],['東方神起','TVXQ','동방신기','東方神起'],['BLACKPINK','블랙핑크'],['SHINee','샤이니'],['TWICE','트와이스'],['SEVENTEEN','세븐틴'],['宇多田光','Hikaru Utada','宇多田ヒカル']];
 const queries=[norm(query),...String(query).split(/[|｜]/).map(norm).filter(q=>q.length>=2)].slice(0,6);
 for(const group of aliases){if(group.some(a=>queries.includes(norm(a))))queries.push(...group.map(norm));}
 const tokenGroups=[...new Set(queries)].map(q=>q.split(/\s+/).filter(Boolean));
 const date=v=>{const m=String(v??'').match(/^(\d{4})[/-](\d{2})[/-](\d{2})/);if(!m)return '';const d=m.slice(1).join('-');const t=new Date(d+'T00:00:00Z');return Number.isFinite(+t)&&t.toISOString().slice(0,10)===d?d:'';};
 const time=v=>String(v??'').match(/[ T]([01]\d|2[0-3]):([0-5]\d)/)?.slice(1).join(':')||'';
 const url=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
 const rows=new Map();
 for(const {category,items} of feeds){
  if(!Array.isArray(items))continue;
  for(const item of items){
   const title=String(item?.title??'').trim();if(!title)continue;
   const hay=norm([title,item.showUnit,item.descriptionFilter,item.descriptionFilterHtml].map(v=>String(v??'').replace(/<[^>]*>/g,' ')).join(' '));
   if(!tokenGroups.some(tokens=>tokens.length&&tokens.every(t=>hay.includes(t))))continue;
   for(const show of Array.isArray(item.showInfo)?item.showInfo:[]){
    const day=date(show?.time);if(!day||(year&&!day.startsWith(year+'-')))continue;
    const startTime=time(show.time),name=String(show.locationName||show.location||'').trim();
    const key=JSON.stringify([norm(title),day,startTime,norm(name)]);
    const source={provider:category===17?'文化部演唱會':'文化部音樂表演',url:url(item.sourceWebPromote)||url(item.webSales)||'https://event.moc.gov.tw/'};
    if(rows.has(key)){const old=rows.get(key);if(!old.sources.some(s=>s.provider===source.provider&&s.url===source.url))old.sources.push(source);continue;}
    rows.set(key,{id:key,title,date:day,startTime,venue:{name},artists:[],sources:[source]});
   }
  }
 }
 return [...rows.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.startTime.localeCompare(a.startTime)||a.title.localeCompare(b.title)).slice(0,Math.min(20,Math.max(1,limit)));
}
