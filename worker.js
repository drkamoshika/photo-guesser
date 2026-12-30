const repo = 'https://api.github.com/repos/drkamoshika/photo-guesser';
const headers = {
  'Access-Control-Allow-Origin':'https://drkamoshika.github.io',
  'Access-Control-Allow-Headers':'Content-Type',
  'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
  'Cache-Control':'no-store'
};
const reply = (data,status=200) => Response.json(data,{headers,status});
const valid = (s,n) => typeof s==='string' && s.trim() && s.length<=n;
const coord = (a,b) => Number.isFinite(a)&&Math.abs(a)<=b;

function distance(a,b){
  const r=Math.PI/180
  const h=Math.sin((a.lat-b.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lng-b.lng)*r/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
function score(d,used=0){return Math.max(0,1000-Math.round(200*Math.log10(1+Math.round(d)/100))-100*used)}
function ranked(rows){
  for(const r of rows)r.points=score(r.d,r.used)
  return rows.sort((a,b)=>Number(!!a.previous)-Number(!!b.previous)||b.points-a.points||a.d-b.d)
}
function leaders(rows){
  return rows.filter(r=>!r.previous).slice(0,3).map(({name,points})=>({name,points}))
}
function stats(rows){
  const ds=rows.filter(r=>!r.previous).map(r=>r.d).sort((a,b)=>a-b)
  const n=ds.length
  return {n,median:n?(ds[Math.floor((n-1)/2)]+ds[Math.floor(n/2)])/2:null}
}
async function handle(req,env,git,path){
  const url=new URL(req.url)
  const get=(file,ref='main')=>git('/contents/'+file+'?ref='+ref,undefined,'GET',true)
  async function optional(file,ref){
    try{return await get(file,ref)}catch(e){if(e.message==='404')return null;throw e}
  }
  const idOK=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id)
  const fail=(error,status=400)=>reply({error},status)
  if(req.method==='GET'){
    if(path==='/')return reply({app:'photo-guesser',version:9})
    if(path==='/questions')return reply(await get('questions.json'))
    const id=url.searchParams.get('id')
    if(path==='/scores'&&idOK(id))return reply(ranked(await optional('scores/'+id+'.json')||[]))
    if(['/comments','/before'].includes(path)&&idOK(id))return reply(await optional(path.slice(1)+'/'+id+'.json')||[])
    return fail('Not found',404)
  }
  if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json')return fail('Invalid request',405)
  if(+req.headers.get('Content-Length')>(path==='/questions'?9550000:8192))return fail('容量が大きすぎます',413)
  const b=await req.json()
  if(!['/questions','/before','/comments','/scores'].includes(path))return fail('Not found',404)
  const action=path==='/questions'?(b.action||'create'):path.slice(1)
  if(!['create','edit','delete','comments','before','scores'].includes(action))return fail('不明な操作')
  const id=action==='create'?crypto.randomUUID():b.id
  if(!idOK(id))return fail('問題IDを確認してください')
  const changing=['create','edit','delete'].includes(action)
  const editing=action==='edit'||action==='delete'
  const hasPhotos=action==='create'||action==='edit'&&b.photos!==undefined
  if(!changing&&!valid(b.name,32))return fail('名前を入力してください')
  if(changing&&!valid(b.author,32))return fail('出題者名を入力してください')
  if(changing&&action!=='delete'){
    if(!valid(b.place,120)||!coord(b.lat,85.05113)||!coord(b.lng,180)||!Array.isArray(b.hints)||b.hints.length>3||!b.hints.every(h=>valid(h,160))||typeof b.note!=='string'||b.note.length>1500)return fail('地名・ピン・ヒント・解説を確認してください')
  }
  if(changing && b.level!==undefined && (!Number.isInteger(b.level)||b.level<0||b.level>5))return fail('難易度を確認してください')
  if(changing && b.intro!==undefined && (typeof b.intro!=='string'||b.intro.length>500))return fail('ひとことは500文字以内で入力してください')
  if((action==='comments'||action==='before')&&!valid(b.text,500))return fail('コメントは1〜500文字で入力してください')
  if(action==='scores'&&(!coord(b.lat,85.05113)||!coord(b.lng,180)||!Number.isInteger(b.used)||b.used<0))return fail('回答を確認してください')
  const jpeg=(x,n)=>typeof x==='string'&&x.length<=n&&x.startsWith('/9j/')&&x.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(x)
  if(hasPhotos&&(!Array.isArray(b.photos)||!b.photos.length||b.photos.length>5||!b.photos.every(p=>jpeg(p,1800000))||!jpeg(b.thumb,250000)))return fail('写真を確認してください')
  const scores='scores/'+id+'.json',comments='comments/'+id+'.json',before='before/'+id+'.json'
  const blob=(path,sha)=>({path,mode:'100644',type:'blob',sha})
  const json=(path,value)=>({path,mode:'100644',type:'blob',content:JSON.stringify(value,null,2)})
  const pic=i=>'photos/'+id+'/'+i+'.jpg'
  const uploads=[]
  function rate(q,p){
    p.d=Math.round(distance(q,p));p.points=score(p.d,p.used)
  }
  for(let attempt=0;attempt<3;attempt++){
    const head=await git('/commits/main')
    const all=await get('questions.json',head.sha)
    const changes=[]
    let q=all.find(v=>v.id===id),result
    if(action!=='create'&&!q)return fail('問題が見つかりません',404)
    if(editing&&q.author!==b.author.trim())return fail('出題時のニックネームと一致しません',403)
    if((editing||action==='scores')&&(q.rev||0)!==(b.rev||0))return fail('問題が更新されました。再読み込みしてください',409)
    const now=new Date().toISOString()
    if(action==='comments'||action==='before'){
      const thread=action==='before'?before:comments
      const items=await optional(thread,head.sha)||[]
      items.push({name:b.name.trim(),text:b.text.trim(),created:now})
      q[action+'Count']=items.length
      changes.push(json(thread,items),json('questions.json',all));result=items
    }else{
      if(action==='scores'){
        if(b.used>q.hints.length)return fail('ヒント数を確認してください')
        const rows=await optional(scores,head.sha)||[]
        if(rows.some(r=>r.name===b.name.trim()))return fail('この名前の記録は登録済みです',409)
        const row={name:b.name.trim(),used:b.used}
        row.d=Math.round(distance(q,b));row.points=score(row.d,row.used)
        if(b.publishPin===true){row.lat=b.lat;row.lng=b.lng}
        rows.push(row);ranked(rows)
        q.top=leaders(rows);q.stats=stats(rows);changes.push(json(scores,rows));result=rows
      }else if(action==='delete'){
        for(let i=0;i<=q.count;i++)changes.push(blob(pic(i),null))
        for(const file of [scores,comments,before])if(await optional(file,head.sha))changes.push(blob(file,null))
        all.splice(all.indexOf(q),1)
        result={deleted:true}
      }else{
        if(action==='create'){
          const author=b.author.trim()
          const counters=new Map(await optional('numbers.json',head.sha)||[])
          const number=Math.max(counters.get(author)||0,...all.filter(x=>x.author===author).map(x=>x.number||0))+1
          counters.set(author,number);changes.push(json('numbers.json',[...counters]))
          q={id,number,author,top:[],beforeCount:0,commentsCount:0,created:now,count:0};all.unshift(q)
        }else{
          if(q.lat!==b.lat||q.lng!==b.lng){
            const rows=await optional(scores,head.sha)
            if(rows){
              for(const row of rows){
                if(Number.isFinite(row.lat))rate(b,row)
                else row.previous=true
              }
              ranked(rows)
              q.top=leaders(rows);q.stats=stats(rows)
              changes.push(json(scores,rows))
            }
          }
          q.edited=now
        }
        if(hasPhotos){
          if(!uploads.length)for(const [i,content] of [b.thumb,...b.photos].entries()){
            const file=await git('/git/blobs',{content,encoding:'base64'})
            uploads.push(blob(pic(i),file.sha))
          }
          changes.push(...uploads)
          for(let i=b.photos.length+1;i<=q.count;i++)changes.push(blob(pic(i),null))
          q.count=b.photos.length;q.photoRev=crypto.randomUUID()
        }
        Object.assign(q,{level:b.level??q.level??0,intro:(b.intro??q.intro??'').trim(),place:b.place.trim(),lat:b.lat,lng:b.lng,hints:b.hints,note:b.note.trim(),rev:(q.rev||0)+1})
        result=q
      }
      changes.push(json('questions.json',all))
    }
    const tree=await git('/git/trees',{base_tree:head.commit.tree.sha,tree:changes})
    const commit=await git('/git/commits',{message:'Photo Guesser '+action+' '+id,tree:tree.sha,parents:[head.sha]})
    try{
      await git('/git/refs/heads/main',{sha:commit.sha,force:false},'PATCH')
      return reply(result,201)
    }catch(e){if(!['409','422'].includes(e.message))throw e}
  }
  return fail('同時更新がありました。再度お試しください',409)
}
export default {
  async fetch(req,env) {
    if(req.method==='OPTIONS') return new Response(null,{headers});
    const path=new URL(req.url).pathname;
    async function git(route,body,method='POST',raw=false) {
      const r=await fetch(repo+route,{
        method:body?method:'GET',
        headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,'User-Agent':'photo-guesser',
          Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json',
          'Content-Type':'application/json'},
        body:JSON.stringify(body)
      });
      if(!r.ok) throw new Error(String(r.status));
      return r.json();
    }
    try{return await handle(req,env,git,path)}
    catch(e){return reply({error:'保存先との通信に失敗しました。再読み込みして確認してください。'},502)}
  }
};