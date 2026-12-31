const prefectures='北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ')
const reactions=['👍 良問','😇 難しすぎる','📸 いい写真','✈️ 行ってみたい']
const socialKey=kind=>JSON.stringify([kind,player])
const dayJST=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10)
function daily(){
  const day=dayJST(),k=socialKey('daily'),saved=read(k)
  const fixed=saved?.day===day&&list.find(q=>q.id===saved.id&&!isMine(q))
  if(fixed)return fixed
  const pool=list.filter(q=>!isMine(q)&&!answered(q))
  if(!pool.length)return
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
function homeExtras(){
  const rules=document.querySelector('.rules')
  rules.insertAdjacentHTML('beforebegin','<div class="journey"><button id="atlasLink" onclick="go(\'map\')"></button><button id="daily"></button></div><section id="news" aria-label="みんなの動き"></section>')
  const host=$('news')
  function tiles(){
    const q=daily(),n=list.filter(q=>isMine(q)||answered(q)).length
    $('atlasLink').innerHTML='<span>制覇マップ　→</span><small>出題・回答した '+n+' 地点を見る</small>'
    $('daily').innerHTML=q?'<img alt="" src="'+image(q,0)+'"><span>今日の一問　→</span><small>'+code(q)+(answered(q)?' · 回答済み':'')+'</small>':'全問クリア！<small>次は写真を出題する →</small>'
    $('daily').onclick=()=>go(q?destination(q):'new')
  }
  tiles()
  const k=socialKey('activity'),state=read(k)||{seen:{},events:[]}
  function draw(){
    if(!host.isConnected)return
    const events=state.events.filter(e=>list.some(q=>q.id===e.id)).slice(0,20)
    const html=events.map(e=>{
      const q=list.find(q=>q.id===e.id)
      return '<button class="plain" data-id="'+esc(q.id)+'">'+(e.type==='post'?'📷 '+esc(q.author)+' が新しい問題を投稿 · '+code(q):e.type==='record'?'🏆 '+code(q)+' の最高記録を '+esc(e.name)+' が更新 · '+e.points+'点':e.type==='comment'?'💬 '+code(q)+' にコメント・リアクションが届きました':'🎯 '+esc(e.name)+' があなたの '+code(q)+' に挑戦 · '+e.points+'点')+'</button>'
    })
    const open=host.querySelector('details')?.open
    host.innerHTML='<b>みんなの動き</b>'+html.slice(0,3).join('')+(html.length>3?'<details '+(open?'open':'')+'><summary>もっと見る</summary>'+html.slice(3).join('')+'</details>':'')+(html.length?'':'<small>新しい出題や友達の挑戦がここに届きます。</small>')
    for(const b of host.querySelectorAll('button'))b.onclick=()=>go(destination(list.find(q=>q.id===b.dataset.id)))
    save(k,state)
  }
  function add(q,type,r={}){
    state.events.unshift({id:q.id,type,name:r.name,points:r.points})
    state.events.length=Math.min(state.events.length,30)
  }
  async function update(){
    if(!host.isConnected)return
    tiles()
    const pending=[]
    for(const q of [...list].reverse()){
      const old=state.seen[q.id],leader=q.top?.[0],n=q.stats?.n||0
      const next=state.seen[q.id]={n,rev:q.rev,best:leader?.points,count:q.commentsCount||0,names:old?.names||[]}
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
  const entries=visible.map(q=>{
    const a=answerFor(q)
    const d=a?distance(q,a):read(socialKey('played')+q.id)?.d
    return {q,d,kind:isMine(q)?0:d<=100?2:1}
  })
  $('main').innerHTML=`<span class="tag">PHOTO GUESSER</span><h1>制覇マップ</h1>
    <div class="row"><b id="progress"></b><button class="plain" onclick="go('new')">出題する ＋</button></div>
    <progress id="bar" max="47" value="0"></progress>
    <div class="chips" id="legend"></div><div id="travelMap" class="map"></div>
    <small>自分の出題と回答済みの撮影地だけを表示。100 m以内はこの端末の直近の回答を優先します。</small>
    <details id="prefList"><summary>47都道府県の達成状況</summary><div></div><small id="missing"></small></details>
    <details id="groupPrefs"><summary>みんなの未出題エリアを見る（未回答のヒントになります）</summary><p></p></details>
    <div id="stops"></div>`
  const root=$('stops')
  makeMap('travelMap')
  const layer=map&&L.layerGroup().addTo(map)
  const colors=['#00795d','#2365b5','#ffc22f'],labels=['自分の出題','回答済み','100 m以内']
  let filter=-1
  function draw(){
    const group=entries.filter(e=>filter<0||filter===e.kind)
    $('legend').innerHTML=['すべて',...labels].map((label,i)=>'<button aria-pressed="'+(filter===i-1)+'">'+(i?'<b style="color:'+colors[i-1]+'">●</b> ':'')+label+' '+(i?entries.filter(e=>e.kind===i-1).length:entries.length)+'</button>').join('')
    Array.from($('legend').children).forEach((b,i)=>b.onclick=()=>{filter=i-1;draw()})
    layer?.clearLayers()
    const bounds=[]
    root.replaceChildren()
    for(const {q,d,kind} of group){
      const pos=[q.lat,q.lng]
      bounds.push(pos)
      const html='<img loading="lazy" alt="" src="'+image(q,0)+'"><span>'+esc(q.place)+'<small>'+code(q)+' · '+labels[kind]+(kind&&Number.isFinite(d)?' · '+fmt(d).join(' '):'')+'</small></span>'
      const b=document.createElement('button')
      b.innerHTML=html;b.className='stop'
      b.onclick=()=>go(destination(q));root.append(b)
      if(layer)L.circleMarker(pos,{radius:9,weight:2,color:'#fff',fillColor:colors[kind],fillOpacity:1}).addTo(layer).bindPopup(b.cloneNode(true).outerHTML).on('popupopen',e=>{e.popup.getElement().querySelector('button.stop').onclick=b.onclick})
    }
    if(!group.length)root.innerHTML='<p>まだ地点がありません。<button onclick="go(\'list\')">挑戦する →</button></p>'
    map?.fitBounds(bounds.length?bounds:[[26,127],[45,145]],{padding:[25,25],maxZoom:10})
  }
  draw()
  function counts(){
    const found=new Set(entries.map(e=>e.pref).filter(Boolean))
    $('progress').textContent=found.size+' / 47 都道府県を制覇'
    $('bar').value=found.size
    $('prefList').querySelector('div').innerHTML=prefectures.map(p=>'<span class="'+(found.has(p)?'visited':'')+'">'+(found.has(p)?'✓ ':'')+p+'</span>').join('')
    const missing=entries.filter(e=>!e.pref).length
    $('missing').textContent=missing?'都道府県を特定できていない '+missing+' 地点は集計外です。':''
  }
  for(const e of entries)e.pref=knownPref(e.q)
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
  const groupPrefs=$('groupPrefs')
  groupPrefs.ontoggle=async()=>{
    if(!groupPrefs.open)return
    const area=groupPrefs.querySelector('p')
    area.textContent='集計中…'
    const found=new Set()
    let unknown=0
    for(const q of list){
      if(!root.isConnected||!groupPrefs.open)return
      const pref=await resolvePref(q)
      if(pref)found.add(pref)
      else unknown++
    }
    area.textContent='みんなで '+found.size+' / 47 都道府県。'+(unknown?'県名不明が '+unknown+' 地点あるため暫定です。':'')+(found.size===47?'全国制覇！':'未出題は '+prefectures.filter(p=>!found.has(p)).join('、'))
  }
  async function recoverScores(){
    for(const q of list){
      if(!root.isConnected)return
      if(isMine(q)||answerFor(q)||!q.stats?.n)continue
      const key=socialKey('played')+q.id
      const cached=read(key)
      if(cached&&cached.rev===q.rev)continue
      if(!answered(q)&&q.stats.n<=3)continue
      try{
        const res=await fetch(api.replace('/questions','/scores?id='+q.id))
        if(!res.ok)continue
        const rows=await res.json()
        if(!root.isConnected)return
        const mine=rows.find(r=>!r.previous&&r.name===player)
        if(!mine)continue
        save(key,{d:mine.d,rev:q.rev})
        let entry=entries.find(e=>e.q===q)
        if(!entry){
          entry={q,pref:knownPref(q)}
          entries.push(entry);counts();resolve()
        }
        entry.d=mine.d;entry.kind=mine.d<=100?2:1
        draw()
      }catch{}
    }
  }
  recoverScores()
}
