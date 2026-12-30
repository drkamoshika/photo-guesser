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
    try {
      if(req.method==='GET' && path==='/') return reply({app:'photo-guesser',version:1});
      if(path!=='/questions') return reply({error:'Not found'},404);
      if(req.method==='GET') return reply(await git('/contents/questions.json?ref=main',undefined,'GET',true));
      if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json') return reply({},405);
      if(+req.headers.get('Content-Length')>9500000) return reply({error:'写真の容量が大きすぎます'},413);
      const {password,author,place,lat,lng,hints,photos,thumb}=await req.json();
      if(!env.APP_PASSWORD||password!==env.APP_PASSWORD) return reply({error:'投稿用の合言葉が違います'},403);
      const jpeg=(x,n)=>typeof x==='string'&&x.length<=n&&x.startsWith('/9j/')&&x.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(x);
      if(!valid(author,32)||!valid(place,120)||!coord(lat,85.05113)||!coord(lng,180)||
         !Array.isArray(hints)||hints.length>3||!hints.every(h=>valid(h,160))||
         !Array.isArray(photos)||!photos.length||photos.length>5||!photos.every(p=>jpeg(p,1800000))||!jpeg(thumb,250000))
        return reply({error:'写真・地名・ピン・入力内容をご確認ください'},400);
      const id=crypto.randomUUID();
      const q={id,author,place,lat,lng,hints,count:photos.length,created:new Date().toISOString()};
      const entry=(path,sha)=>({path,sha,mode:'100644',type:'blob'});
      const files=[];
      for(const [i,content] of [thumb,...photos].entries()){
        const blob=await git('/git/blobs',{content,encoding:'base64'});
        files.push(entry('photos/'+id+'/'+i+'.jpg',blob.sha));
      }
      // Advance main only if the new commit still includes the current tip.
      for(let attempt=0;attempt<3;attempt++){
        const head=await git('/commits/main');
        const list=await git('/contents/questions.json?ref='+head.sha,undefined,'GET',true);
        const index=await git('/git/blobs',{content:JSON.stringify([q,...list],null,2),encoding:'utf-8'});
        const tree=await git('/git/trees',{base_tree:head.commit.tree.sha,tree:[...files,entry('questions.json',index.sha)]});
        const commit=await git('/git/commits',{message:'Add photo question '+id,tree:tree.sha,parents:[head.sha]});
        try{
          await git('/git/refs/heads/main',{sha:commit.sha,force:false},'PATCH');
          return reply(q,201);
        }catch(e){if(!['409','422'].includes(e.message))throw e}
      }
      return reply({error:'同時投稿がありました。再度お試しください'},409);
    } catch(e) {
      return reply({error:'GitHubとの通信に失敗しました。時間をおいて再度お試しください'},502);
    }
  }
};
