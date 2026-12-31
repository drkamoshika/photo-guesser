const prefectures='北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ')
const reactions=['👍 良問','😇 難しすぎる','📸 いい写真','✈️ 行ってみたい']
const socialKey=kind=>JSON.stringify([kind,player])
const dayJST=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10)
function daily(){
  const day=dayJST(),k=socialKey('daily'),saved=read(k)
  const fixed=saved?.day===day&&list.find(q=>q.id===saved.id&&!isMine(q))
  const pool=list.filter(q=>!isMine(q)&&!answered(q))
  if(!pool.length)return
  if(fixed)return fixed
  const q=pool[Math.floor(Math.random()*pool.length)]
  save(k,{day,id:q.id})
  return q
}
function answered(q){
  return answerFor(q)||q.top?.some(r=>r.name===player)||read(socialKey('played')+q.id)
}
function destination(q){
  return answerFor(q)?'result/'+q.id:isMine(q)||answered(q)?'review/'+q.id:'q/'+q.id
}
const activityClock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function activityTime(e){
  const at=e.at||e.observed
  if(!at||!Number.isFinite(Date.parse(at)))return '時刻不明'
  return activityClock.format(new Date(at))+(e.at?'':' 確認')
}
// Older score rows have no timestamp. Match only verified score commits.
async function fillActivityTimes(events,active){
  const missing=events.filter(e=>!e.at&&list.some(q=>q.id===e.id))
  if(!missing.length||!active())return
  const scores=missing.filter(e=>e.type==='play'||e.type==='record')
  if(scores.length){
    try{
      const res=await fetch('https://api.github.com/repos/drkamoshika/photo-guesser/commits?per_page=100')
      if(!res.ok)throw Error()
      const history=await res.json()
      for(const id of new Set(scores.map(e=>e.id))){
        const commits=history.filter(c=>c.commit.message==='Photo Guesser scores '+id)
        const targets=scores.filter(e=>e.id===id)
        const q=list.find(q=>q.id===id)
        if(!q||!active())return
        if(commits.length===1&&q.stats?.n===1&&q.top?.length===1&&history.length<100){
          for(const e of targets)if(e.name===q.top[0].name)e.at=commits[0].commit.committer.date
          continue
        }
        let previous=new Set()
        for(const c of commits.reverse()){
          if(!active()||targets.every(e=>e.at))break
          const r=await fetch('https://raw.githubusercontent.com/drkamoshika/photo-guesser/'+c.sha+'/scores/'+id+'.json')
          if(!r.ok)break
          const rows=await r.json()
          const added=rows.filter(row=>!previous.has(row.name))
          if(added.length===1){
            for(const e of targets)if(e.name===added[0].name)e.at=c.commit.committer.date
          }
          previous=new Set(rows.map(row=>row.name))
        }
      }
    }catch{}
  }
  for(const e of missing.filter(e=>e.type==='comment')){
    if(!active())return
    try{
      const res=await fetch(api.replace('/questions','/comments?id='+e.id))
      if(res.ok&&e.count)e.at=(await res.json())[e.count-1]?.created
    }catch{}
  }
}
function homeExtras(){
  const rules=document.querySelector('.rules')
  rules.insertAdjacentHTML('beforebegin','<div class="journey"><button id="atlasLink" onclick="go(\'map\')"></button><button id="daily"></button></div><section id="news" aria-label="みんなの動き"></section>')
  const host=$('news')
  function tiles(){
    const q=daily(),n=list.filter(q=>isMine(q)||answered(q)).length
    $('atlasLink').innerHTML='<span>制覇マップ　→</span><small>出題・回答した '+n+' 地点を見る</small>'
    $('daily').hidden=!q
    $('atlasLink').style.gridColumn=q?'':'1 / -1'
    if(!q){
      $('daily').replaceChildren()
      $('daily').onclick=null
      return
    }
    $('daily').innerHTML='<img alt="" src="'+image(q,0)+'"><span>今日の一問　→</span><small>'+code(q)+(answered(q)?' · 回答済み':'')+'</small>'
    $('daily').onclick=()=>go(destination(q))
  }
  tiles()
  const k=socialKey('activity'),state=read(k)||{seen:{},events:[]}
  function draw(){
    if(!host.isConnected)return
    for(const e of state.events)if(e.type==='post')e.at=list.find(q=>q.id===e.id)?.created
    const time=e=>Date.parse(e.at||e.observed)||0
    state.events.sort((a,b)=>time(b)-time(a))
    const events=state.events.filter(e=>list.some(q=>q.id===e.id)).slice(0,20)
    const html=events.map(e=>{
      const q=list.find(q=>q.id===e.id)
      return '<button class="plain" data-id="'+esc(q.id)+'"><time>'+activityTime(e)+'</time><span>'+(e.type==='post'?'📷 '+esc(q.author)+' が新しい問題を投稿 · '+code(q):e.type==='record'?'🏆 '+code(q)+' の最高記録を '+esc(e.name)+' が更新 · '+e.points+'点':e.type==='comment'?'💬 '+code(q)+' にコメント・リアクションが届きました':'🎯 '+esc(e.name)+' があなたの '+code(q)+' に挑戦 · '+e.points+'点')+'</span></button>'
    })
    const open=host.querySelector('details')?.open
    host.innerHTML='<b>みんなの動き</b>'+html.slice(0,3).join('')+(html.length>3?'<details '+(open?'open':'')+'><summary>もっと見る</summary>'+html.slice(3).join('')+'</details>':'')+(html.length?'':'<small>新しい出題や友達の挑戦がここに届きます。</small>')
    for(const b of host.querySelectorAll('button'))b.onclick=()=>go(destination(list.find(q=>q.id===b.dataset.id)))
    save(k,state)
  }
  function add(q,type,r={}){
    retryAt=0
    state.events.unshift({id:q.id,type,name:r.name,points:r.points,at:r.created,count:q.commentsCount,observed:state.seen[q.id]?.known?new Date().toISOString():null})
    state.events.length=Math.min(state.events.length,30)
  }
  let retryAt=0
  async function update(){
    if(!host.isConnected)return
    tiles()
    const pending=[]
    for(const q of [...list].reverse()){
      const old=state.seen[q.id],leader=q.top?.[0],n=q.stats?.n||0
      const next=state.seen[q.id]={known:!!old,n,rev:q.rev,best:leader?.points,count:q.commentsCount||0,names:old?.names||[]}
      if(!old)add(q,'post')
      if(old&&isMine(q)&&next.count>old.count)add(q,'comment')
      if(isMine(q)&&n){
        if(n>3&&(old?.n!==n||next.names.length<n||old?.rev!==q.rev))pending.push([q,next])
        else if(n<=3)challenges(q,next,q.top||[])
      }
      if(old&&old.rev===q.rev&&leader?.points>old.best)add(q,'record',leader)
    }
    draw()
    for(const [q,next] of pending){
      try{
        const res=await fetch(api.replace('/questions','/scores?id='+q.id))
        if(!res.ok)continue
        const rows=await res.json()
        if(!host.isConnected||state.seen[q.id]!==next)return
        challenges(q,next,rows.filter(r=>!r.previous));draw()
      }catch{}
    }
    if(Date.now()>=retryAt&&host.isConnected){
      retryAt=Date.now()+300000
      await fillActivityTimes(state.events,()=>host.isConnected)
      draw()
    }
  }
  function challenges(q,next,rows){
    for(const r of rows)if(r.name!==player&&!next.names.includes(r.name))add(q,'play',r)
    next.names=rows.map(r=>r.name)
  }
  update()
  return update
}

function knownPref(q){
  return prefectures.find(p=>q.place.startsWith(p))||read('pref:'+q.lat+','+q.lng)
}
async function resolvePref(q){
  const cached=knownPref(q)
  if(cached)return cached
  try{
    const mod=await import('https://esm.sh/@geolonia/open-reverse-geocoder?bundle')
    const a=await (mod.openReverseGeocoder||mod.default.openReverseGeocoder)([q.lng,q.lat])
    if(prefectures.includes(a?.prefecture)){
      save('pref:'+q.lat+','+q.lng,a.prefecture)
      return a.prefecture
    }
  }catch{}
}
function atlas(){
  const visible=list.filter(q=>isMine(q)||answered(q))
  const entries=visible.map(q=>({q,pref:knownPref(q)}))
  $('main').innerHTML=`<span class="tag">PHOTO GUESSER</span><h1>制覇マップ</h1>
    <div class="row"><b id="progress"></b><button class="plain" onclick="go('new')">出題する ＋</button></div>
    <progress id="bar" max="47" value="0"></progress>
    <div class="chips" id="legend" role="group" aria-label="出題者で絞り込み"></div><div id="travelMap" class="map"></div>
    <small>ピンの色は出題者別です。自分の出題と回答済みの撮影地だけを表示します。</small>
    <details id="prefList"><summary>47都道府県の達成状況</summary><div></div><small id="missing"></small></details>
    <details id="groupPrefs" hidden><summary>みんなの未出題エリアを見る</summary><p></p></details>
    <div id="stops"></div>`
  const root=$('stops')
  makeMap('travelMap')
  const layer=map&&L.layerGroup().addTo(map)
  const colors=['#008569','#2765ce','#c25119','#9550b3','#b92e62','#087d9b']
  let filter=null
  const selected=()=>entries.filter(({q})=>filter===null||filter===q.author)
  function draw(){
    const group=selected()
    const authors=[...new Set(entries.map(e=>e.q.author))].sort((a,b)=>a.localeCompare(b,'ja'))
    const color=name=>{
      const i=authors.indexOf(name)
      return colors[i]||'hsl('+Math.round(i*137.5%360)+' 70% 40%)'
    }
    const options=[null,...authors]
    $('legend').innerHTML=options.map(name=>{
      const n=name===null?entries.length:entries.filter(e=>e.q.author===name).length
      const label=name===null?'すべて':'<b style="color:'+color(name)+'">●</b> '+esc(name)
      return '<button aria-pressed="'+(filter===name)+'">'+label+' '+n+'</button>'
    }).join('')
    Array.from($('legend').children).forEach((b,i)=>b.onclick=()=>{filter=options[i];draw();counts()})
    layer?.clearLayers()
    const bounds=[]
    root.replaceChildren()
    for(const {q} of group){
      const pos=[q.lat,q.lng]
      bounds.push(pos)
      const html='<img loading="lazy" alt="" src="'+image(q,0)+'"><span>'+esc(q.place)+'<small>'+'<b style="color:'+color(q.author)+'">●</b> 出題 '+esc(q.author)+' · '+code(q)+'</small></span>'
      const b=document.createElement('button')
      b.innerHTML=html;b.className='stop'
      b.onclick=()=>go(destination(q));root.append(b)
      if(layer)L.circleMarker(pos,{radius:9,weight:2,color:'#fff',fillColor:color(q.author),fillOpacity:1}).addTo(layer).bindTooltip(esc(q.author)).bindPopup(b.cloneNode(true).outerHTML).on('popupopen',e=>{e.popup.getElement().querySelector('button.stop').onclick=b.onclick})
    }
    if(!group.length)root.innerHTML='<p>まだ地点がありません。<button onclick="go(\'list\')">挑戦する →</button></p>'
    map?.fitBounds(bounds.length?bounds:[[26,127],[45,145]],{padding:[25,25],maxZoom:10})
  }
  draw()
  function counts(){
    const found=new Set(selected().map(e=>e.pref).filter(Boolean))
    $('progress').textContent=found.size+' / 47 都道府県を制覇'
    $('bar').value=found.size
    const group=$('groupPrefs')
    group.hidden=filter!==null||entries.length!==list.length||!list.length||entries.some(e=>!e.pref)
    if(!group.hidden){
      const remaining=prefectures.filter(p=>!found.has(p))
      group.querySelector('p').textContent=remaining.length?'未出題は '+remaining.join('、'):'全国制覇！'
    }
    $('prefList').querySelector('div').innerHTML=prefectures.map(p=>'<span class="'+(found.has(p)?'visited':'')+'">'+(found.has(p)?'✓ ':'')+p+'</span>').join('')
    const missing=selected().filter(e=>!e.pref).length
    $('missing').textContent=missing?'都道府県を特定できていない '+missing+' 地点は集計外です。':''
  }
  counts()
  async function resolve(){
    for(const e of entries){
      if(!root.isConnected)return
      if(!e.pref){
        e.pref=await resolvePref(e.q)
        if(root.isConnected)counts()
      }
    }
  }
  resolve()
  async function recoverScores(){
    for(const q of list){
      if(!root.isConnected)return
      if(isMine(q)||answered(q)||!(q.stats?.n>3))continue
      const key=socialKey('played')+q.id
      try{
        const res=await fetch(api.replace('/questions','/scores?id='+q.id))
        if(!res.ok)continue
        const rows=await res.json()
        if(!root.isConnected)return
        const mine=rows.find(r=>!r.previous&&r.name===player)
        if(!mine)continue
        save(key,{d:mine.d,rev:q.rev})
        entries.push({q,pref:knownPref(q)})
        counts();resolve()
        draw()
      }catch{}
    }
  }
  recoverScores()
}
