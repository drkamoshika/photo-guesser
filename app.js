const $=id=>document.getElementById(id)
const api='https://photo-guesser-api.lvtm-pal.workers.dev/questions'
const sample={id:'demo',place:'東京都港区・東京タワー',lat:35.65858,lng:139.74543,author:'練習問題',count:1,hints:['関東地方です','港区の展望台から撮影','高さ333 mの電波塔です']}
const image=(q,i)=>q.id==='demo'?'https://upload.wikimedia.org/wikipedia/commons/8/8f/View_seen_from_Tokyo_Tower.JPG':`https://raw.githubusercontent.com/drkamoshika/photo-guesser/main/photos/${q.id}/${i}.jpg${q.photoRev?"?v="+q.photoRev:""}`
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const date=q=>q.created?new Date(q.created).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'})+' JST':'撮影地点を当ててみよう'
const code=q=>q.id==='demo'?'練習問題':esc(q.author)+String(q.number||list.slice(list.indexOf(q)).filter(x=>x.author===q.author).length).padStart(2,'0')
function score(d,used=0){return Math.max(0,1000-Math.round(200*Math.log10(1+Math.round(d)/100))-100*used)}
function ranked(rows){
  for(const r of rows)r.points=score(r.d,r.used)
  return rows.sort((a,b)=>Number(!!a.previous)-Number(!!b.previous)||b.points-a.points||a.d-b.d)
}
function leaders(rows){
  return rows.filter(r=>!r.previous).slice(0,3).map(({name,points})=>({name,points}))
}
function commentBadge(q){
  const n=(q.beforeCount||0)+(q.commentsCount||0)
  return n?`<span class="chatCount" aria-label="コメント合計${n}件"><svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h10q3 0 3 3v6q0 3-3 3H9l-5 3v-3q-2 0-2-3V6q0-3 3-3Z"/></svg>${n}</span>`:''
}
function topThree(q){
  if(!q.top?.length)return ''
  return '<div class="podium"><small>TOP 3</small>'+q.top.slice(0,3).map(row=>
    `<div><i>${q.top.findIndex(r=>r.points===row.points)+1}</i><span>${esc(row.name)}</span><b>${Number(row.points)}<em>点</em></b></div>`
  ).join('')+'</div>'
}
function stats(rows){
  const ds=rows.filter(r=>!r.previous).map(r=>r.d).sort((a,b)=>a-b)
  const n=ds.length
  return {n,median:n?(ds[Math.floor((n-1)/2)]+ds[Math.floor(n/2)])/2:null}
}
let player=read('username')||''
function isMine(q){return q.id!=='demo'&&player===q.author}
function key(q){return 'answer:'+player+':'+q.id}
function answerFor(q){return read(key(q))||(read('legacyOwner')===player?read(q.id):null)}
function identify(){
  $('nav').hidden=true
  $('main').innerHTML=`<form id="identity" class="panel">
    <span class="tag">PHOTO GUESSER</span><h1>どんな名前で遊ぶ？</h1>
    <label for="username">ユーザーネーム</label>
    <input id="username" autocomplete="nickname" maxlength="32" placeholder="友達にわかる名前" required>
    <p>出題・回答・コメントに共通の名前です。友達と違う名前を使ってください。</p>
    <p><small>リアクションは名前付きのコメントとして公開されます。回答すると、名前・得点・ヒント数・地図に置いたピンがGitHubに自動公開されます。ランキングは各問題の初回のみ。練習問題は対象外です。</small></p>
    <button class="primary">${player?'変更する':'はじめる'}</button>${player?'<button type="button" id="cancel">戻る</button>':''}</form>`
  $('username').value=player||read('player')||read('author')||''
  if(player)$('cancel').onclick=render
  $('identity').onsubmit=e=>{
    e.preventDefault()
    const name=$('username').value.trim()
    if(!name)return toast('名前を入力してください')
    if(!read('legacyOwner'))save('legacyOwner',name)
    player=name;save('username',name);render()
  }
}
function difficulty(q){
  if(q.level)return '難易度 '+'★'.repeat(q.level)+'☆'.repeat(5-q.level)
  const s=q.stats
  if(!s||s.n<3)return '難易度 集計中'
  const n=1+[500,5000,25000,100000].filter(d=>s.median>=d).length
  return '難易度 '+'★'.repeat(n)+'☆'.repeat(5-n)
}
function discussion(q,before=false){
  const host=$('discussion')
  const url=api.replace('/questions',before?'/before':'/comments')
  host.innerHTML=`${before?'<h2>チャット</h2>':'<h2>回答後のコメント</h2>'}
    ${before?'<small>回答前の人も読めます。ネタバレは回答後のコメントへ。</small>':''}
    <div id="comments"></div>
    <form id="commentForm"><textarea aria-label="コメント" id="words" maxlength="500" rows="2" required placeholder="${before?'写真の印象や出題者への質問など':'どこが決め手だった？'}"></textarea>
    <div class="row"><button type="button" class="plain" id="reloadComments">更新</button><button class="primary">送信</button></div></form>`
  const area=$('comments'),form=$('commentForm'),words=$('words')
  let sequence=0
  function show(items){
    if(!host.isConnected)return
    q[before?'beforeCount':'commentsCount']=items.length
    if(!before){
      const feedback=$('feedback')
      feedback.innerHTML='<div class="chips"></div><small>名前付きで公開 · 各スタンプは1人1回</small>'
      for(const label of reactions){
        const names=new Set(items.filter(i=>i.text===label).map(i=>i.name))
        const b=document.createElement('button')
        b.textContent=label+' '+names.size
        b.title=[...names].join('、')
        b.setAttribute('aria-pressed',names.has(player))
        b.disabled=names.has(player)||isMine(q)||!answered(q)
        b.onclick=()=>send(label,true)
        feedback.firstChild.append(b)
      }
    }
    area.innerHTML=items.filter(i=>before||!reactions.includes(i.text)).map(item=>`<article><b>${esc(item.name)}</b>　<small>${date(item)}</small><p class="words">${esc(item.text)}</p></article>`).join('')||(before?'<p>まだメッセージはありません。</p>':'<p>まだコメントはありません。</p>')
  }
  async function load(){
    const seq=++sequence
    area.textContent='読み込み中…'
    try{
      const res=await fetch(url+'?id='+q.id)
      if(!res.ok)throw Error()
      const items=await res.json()
      if(sequence===seq)show(items)
    }catch{if(sequence===seq)area.textContent='コメントを取得できませんでした'}
  }
  load()
  $('reloadComments').onclick=load
  form.onsubmit=async e=>{
    e.preventDefault()
    send(words.value.trim())
  }
  async function send(text,stamp=false){
    if(form.inert)return
    if(!text)return toast('コメントを入力してください')
    form.inert=true
    if(!before)$('feedback').inert=true
    try{
      const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:q.id,name:player,text})})
      const items=await res.json()
      if(!res.ok)return toast(items.error||'投稿できませんでした')
      if(!host.isConnected)return
      sequence++;if(!stamp)words.value='';show(items)
    }catch{toast('コメントを更新して投稿状況を確認してください')}
    finally{form.inert=false;if(!before&&host.isConnected)$('feedback').inert=false}
  }
}
function resultMap(q,a){
  const detail=$('detail'),target=$('answer'),people=$('people')
  let rows=[],layer
  function draw(){
    if(detail.hidden||!target.isConnected)return
    if(!layer){
      makeMap('answer')
      if(!map)return
      layer=L.layerGroup().addTo(map)
    }
    map.invalidateSize();layer.clearLayers()
    const position=p=>[p.lat,p.lng+360*Math.round((q.lng-p.lng)/360)]
    const answer=position(q),points=[answer]
    const mark=(pos,label,color,radius)=>{
      const text=document.createElement('span');text.textContent=label
      return L.circleMarker(pos,{radius,color:'white',weight:2,fillColor:color,fillOpacity:1}).bindTooltip(text,{direction:'top'}).addTo(layer)
    }
    if(a){
      points.push(position(a))
      L.polyline(points.slice(),{color:'#24394c',dashArray:'6 6'}).addTo(layer)
    }
    const pins=rows.filter(r=>Number.isFinite(r.lat)&&Number.isFinite(r.lng))
    people.replaceChildren()
    for(const row of pins){
      const p=position(row)
      points.push(p)
      const marker=mark(p,row.name,'#087957',9)
      const button=document.createElement('button')
      button.textContent='● '+row.name
      button.onclick=()=>{map.setView(p,Math.max(13,map.getZoom()));marker.openTooltip()}
      people.append(button)
    }
    mark(answer,'正解','#d1442d',11)
    if(a)mark(position(a),'あなた','#165ea0',7)
    const fit=()=>map.fitBounds(points,{padding:[35,35],maxZoom:17,animate:false})
    if(pins.length){
      const all=document.createElement('button');all.textContent='全員を表示';all.onclick=fit;people.prepend(all)
    }
    fit()
  }
  if($('privacy'))$('privacy').onclick=()=>{
    detail.hidden=!detail.hidden
    $('privacy').textContent=detail.hidden?'答え合わせに戻る':'スクショ用に結果だけ表示'
    if(detail.hidden)window.scrollTo(0,0)
    else draw()
  }
  draw()
  return data=>{rows=data;draw()}
}
function manage(q){
  if(isMine(q))$('more').onclick=()=>go('edit/'+q.id)
}
async function removeQuestion(q){
  if(!isMine(q))return
  if(busy||!confirm('写真・問題・全員の記録とコメントを一覧から削除します。GitHubの過去の履歴には残ります。削除しますか？'))return
  busy=true
  const form=$('form');form.inert=true
  try{
    const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',id:q.id,rev:q.rev||0,author:player})})
    const data=await res.json()
    if(!res.ok)return toast(data.error||'削除できませんでした')
    list=list.filter(x=>x.id!==q.id)
    location.replace('#list');toast('問題を削除しました')
  }catch{toast('一覧を更新して削除状況を確認してください')}
  finally{form.inert=false;busy=false}
}

function leaderboard(q,a,onRows){
  const host=$('records')
  if(q.id==='demo')return
  const url=api.replace('/questions','/scores')
  host.innerHTML=`<div class="row"><h2>みんなの記録</h2><button class="plain" id="refresh">更新</button></div>
    <div id="ranking"></div>
    ${onRows?'':'<button id="review">正解とみんなの回答を地図で見る →</button>'}
    <small>1,000点満点。近いほど高得点で、ヒント1つにつき−100点。初回の回答のみ集計。</small>`
  if(!onRows)$('review').onclick=()=>go('review/'+q.id)
  const board=$('ranking')
  let revision=0
  function show(rows){
    if(!host.isConnected)return
    ranked(rows)
    q.top=leaders(rows);q.stats=stats(rows)
    const mine=rows.find(r=>r.name===player&&!r.previous)
    if(mine)save(socialKey('played')+q.id,{d:mine.d,rev:q.rev})
    onRows?.(rows)
    board.innerHTML=onRows?'<p class="difficulty">'+difficulty(q)+(q.stats.n>=3?'　中央値 '+fmt(q.stats.median).join(' '):'')+'</p>':''
    board.innerHTML+=rows.length?`<table><thead><tr><th>順位</th><th>名前</th><th>得点</th><th>誤差</th><th>ヒント</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td>${r.previous?'修正前':rows.findIndex(x=>x.points===r.points)+1}</td><td>${esc(r.name)}</td><td><b>${Number(r.points)}</b></td><td>${fmt(r.d).join(' ')}</td><td>${Number(r.used)}</td></tr>`).join('')}</tbody></table>`:'<p>まだ記録はありません。</p>'
  }
  async function load(){
    const id=++revision
    board.textContent='記録を読み込んでいます…'
    try{
      const r=await fetch(url+'?id='+q.id)
      if(!r.ok)throw Error()
      const rows=await r.json()
      if(id===revision)show(rows)
    }catch{if(id===revision)board.textContent='記録を取得できません。更新を押してください。'}
  }
  $('refresh').onclick=load
  if(!a?.pending){load();return}
  const status=$('sync'),refresh=$('refresh'),retry=$('retry')
  async function submit(){
    refresh.disabled=true;retry.hidden=true
    status.textContent='記録を保存中…'
    try{
      const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({id:q.id,rev:a.rev,name:a.name,lat:a.lat,lng:a.lng,used:a.used,publishPin:true})})
      const data=await response.json()
      const duplicate=response.status===409&&data.error?.includes('登録済み')
      if(!response.ok&&!duplicate)throw Error(data.error||'記録を保存できませんでした')
      a.pending=false;a.repeat=duplicate
      if(read(a.key)?.token===a.token)save(a.key,a)
      status.textContent=duplicate?'再挑戦のためランキングには初回の記録を表示します。':''
      if(duplicate)load()
      else show(data)
    }catch(e){
      status.textContent=e.message||'通信に失敗しました'
      retry.hidden=false;load()
    }finally{refresh.disabled=false}
  }
  retry.onclick=submit;submit()
}
function distance(a,b){
  const r=Math.PI/180
  const h=Math.sin((a.lat-b.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lng-b.lng)*r/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
const fmt=d=>Math.round(d)<1000?[Math.round(d),'m']:[(d/1000).toFixed(d>=100000?0:2),'km']
function read(k){try{return JSON.parse(localStorage.getItem('pg:'+k))}catch{return null}}
function save(k,v){try{localStorage.setItem('pg:'+k,JSON.stringify(v))}catch{toast('この端末に履歴を保存できませんでした')}}
let list=[],timer,map,busy=false
function toast(t){clearTimeout(timer);$('toast').textContent=t;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,4000)}
function go(route=''){if(!busy){if(location.hash.slice(1)===route)render();else location.hash=route}}
async function share(q,text='この写真、どこで撮った？'){
  const url=location.href.split('#')[0]+'#q/'+q.id
  try{if(navigator.share)await navigator.share({text,url})
    else{await navigator.clipboard.writeText(text+'\n'+url);toast('コピーしました')}
  }catch(e){if(e.name!=='AbortError')prompt('問題のリンク',url)}
}
let activeViewer
// Render both the current value and the menu with the site's button typography.
function styleFilter(select){
  const box=document.createElement('div'),trigger=document.createElement('button'),menu=document.createElement('div')
  box.className='filterBox '+select.id+'Box'
  trigger.type='button'
  menu.className='filterChoices'
  menu.id=select.id+'Choices'
  trigger.setAttribute('aria-controls',menu.id)
  select.after(box);box.append(trigger,menu)
  const choices=Array.from(select.options,(option,i)=>{
    const btn=document.createElement('button')
    btn.type='button';btn.textContent=option.text
    btn.onclick=()=>{
      select.selectedIndex=i
      close();trigger.focus()
      select.dispatchEvent(new Event('change',{bubbles:true}))
    }
    menu.append(btn)
    return btn
  })
  function close(){
    menu.hidden=true
    trigger.setAttribute('aria-expanded','false')
    trigger.textContent=select.options[select.selectedIndex].text
    trigger.setAttribute('aria-label',select.getAttribute('aria-label')+'、'+trigger.textContent)
    choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===select.selectedIndex)))
  }
  function open(){
    menu.hidden=false
    trigger.setAttribute('aria-expanded','true')
    choices[select.selectedIndex].focus({preventScroll:true})
  }
  trigger.onclick=()=>menu.hidden?open():close()
  box.onkeydown=e=>{
    if(e.key==='Escape'){close();trigger.focus();return}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
    e.preventDefault()
    if(menu.hidden)return open()
    const i=choices.indexOf(e.target)
    choices[e.key==='Home'?0:e.key==='End'?choices.length-1:(i+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length].focus()
  }
  box.onfocusout=e=>{if(e.relatedTarget&&!box.contains(e.relatedTarget))close()}
  box.closeMenu=close
  close();select.hidden=true
}
document.addEventListener('pointerdown',e=>{
  for(const box of document.querySelectorAll('.filterBox'))if(!box.contains(e.target))box.closeMenu()
})
function render(){
  window.onfocus=null
  activeViewer?.destroy();activeViewer=null
  if(map){map.remove();map=null}
  window.scrollTo(0,0)
  if(!player)return identify()
  $('nav').hidden=false
  const [route,id]=location.hash.slice(1).split('/')
  const q=[...list,sample].find(x=>x.id===id)
  $('nav').textContent=route?'ホームへ':'出題する ＋'
  $('nav').onclick=()=>go(route?'':'new')
  if(route==='map')return atlas()
  if(route==='new')return create()
  if(q&&isMine(q)&&route==='edit')return create(q)
  if(q&&q.id!=='demo'&&route==='review'){
    if(answered(q)||isMine(q)||confirm('正解の場所と回答後のコメントが表示されます。見ますか？'))return result(q,null)
    history.replaceState(null,'','#q/'+q.id)
    return play(q)
  }
  if(q&&['q','edit'].includes(route))return play(q)
  if(route==='result'&&q&&answerFor(q))return result(q,answerFor(q))
  if(route==='q')toast('問題を読み込めませんでした')
  const home=route!=='list'
  $('main').innerHTML=(home?$('cover').innerHTML:'<h1>挑戦する</h1>')+`
    <div class="row"><h2>${home?'最近の投稿':'問題一覧'}　<small id="questionCount">${list.length} 問</small></h2>
    ${home?'<button class="plain" onclick="go(\'list\')">すべて見る →</button>':'<select aria-label="絞り込み" id="filter"><option>すべて</option><option>未挑戦</option><option>挑戦済み</option></select>'}</div>
    ${home?'':'<select aria-label="出題者で絞り込み" id="byAuthor"></select>'}
    <div id="cards" class="grid"></div>`
  if(home){
    $('main').insertAdjacentHTML('afterbegin','<div class="row profile"><b>'+esc(player)+'</b><button class="plain" id="rename">名前を変更</button></div>')
    $('rename').onclick=identify
  }
  const updateHome=home?homeExtras():null
  const authorSelect=$('byAuthor')
  if(!home){
    const counts=new Map()
    for(const q of list)counts.set(q.author,(counts.get(q.author)||0)+1)
    authorSelect.add(new Option('すべての出題者（'+list.length+'問）',''))
    for(const [name,n] of [...counts].sort((a,b)=>a[0].localeCompare(b[0],'ja')))
      authorSelect.add(new Option(name+'（'+n+'問）',name))
    authorSelect.onchange=draw
  }
  function draw(){
    const f=$('filter')?.selectedIndex||0
    const data=(home?list.slice(0,3):list).concat(sample).filter(q=>!f||!!answered(q)===(f===2))
      .filter(q=>!authorSelect?.value||(q.id!=='demo'&&q.author===authorSelect.value))
    if(!home)$('questionCount').textContent=data.filter(q=>q.id!=='demo').length+' 問'
    $('cards').innerHTML=data.map(q=>{
      const a=answerFor(q)
      if(a)a.d=distance(q,a)
      return `<button class="card" data-q="${esc(q.id)}"><img loading="lazy" alt="" src="${image(q,0)}"><span class="badge">${a?'挑戦済み · '+fmt(a.d).join(' '):answered(q)?'挑戦済み':q.id==='demo'?'DEMO':'未挑戦'}</span>${commentBadge(q)}<section>${code(q)}${q.count>1?' · '+q.count+'枚':''}<small>${date(q)}</small>${q.id==='demo'?'':`<small class="difficulty">${difficulty(q)}</small>`}${topThree(q)}</section></button>`
    }).join('')||'<p>該当する問題はありません。</p>'
    for(const card of document.querySelectorAll('.card'))card.onclick=()=>go('q/'+card.dataset.q)
  }
  if(!home){
    $('filter').onchange=draw
    styleFilter($('filter'));styleFilter(authorSelect)
  }
  draw()
  const cards=$('cards')
  const refreshCards=async()=>{
    if(!cards.isConnected)return
    try{
      const response=await fetch(api,{cache:'no-store'})
      if(!response.ok)return
      const fresh=await response.json()
      if(!cards.isConnected||!Array.isArray(fresh))return
      lastListRead=Date.now()
      if(!home&&list.map(q=>q.id+q.author).join()!==fresh.map(q=>q.id+q.author).join()){
        const author=authorSelect.value,f=$('filter').selectedIndex
        list=fresh;render()
        if(Array.from($('byAuthor').options).some(o=>o.value===author))$('byAuthor').value=author
        $('filter').selectedIndex=f
        for(const id of ['filter','byAuthor'])$(id).dispatchEvent(new Event('change'))
        for(const box of document.querySelectorAll('.filterBox'))box.closeMenu()
        return
      }
      list=fresh
      if(home)$('questionCount').textContent=list.length+' 問'
      draw();updateHome?.()
    }catch{}
  }
  if(Date.now()-lastListRead>15000){lastListRead=Date.now();refreshCards()}
  window.onfocus=refreshCards
  if(home){
    const poll=setInterval(()=>{
      if(!cards.isConnected)return clearInterval(poll)
      if(!document.hidden)refreshCards()
    },60000)
  }
}
function makeMap(id,choose){
  if(!window.L){toast('地図を読み込めません。再読み込みしてください');return}
  map=L.map(id,{minZoom:2,worldCopyJump:true}).setView([36,138],5)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map)
  if(!choose)return
  let marker
  function point(p){
    if(Math.abs(p.lat)>85.05113)return
    if(!marker)marker=L.marker(p,{draggable:true}).addTo(map).on('dragend',()=>point(marker.getLatLng()))
    marker.setLatLng(p);choose(p.wrap())
  }
  map.on('click',e=>point(e.latlng))
  point.clear=()=>{if(marker){marker.remove();marker=null}}
  return point
}
function photoViewer(){
  const frame=$('stage'),box=$('lens'),img=$('photo'),points=new Map()
  let z=1,x=0,y=0,fit=0,tap,pinch,lastTap=0,safari=0
  const clamp=(v,n)=>Math.max(-n,Math.min(v,n))
  function draw(){
    const w=box.clientWidth,h=box.clientHeight
    if(!w||!h)return
    if(img.naturalWidth){
      const f=Math.min(w/img.naturalWidth,h/img.naturalHeight)
      if(fit&&fit!==f){x*=f/fit;y*=f/fit}
      fit=f
      x=clamp(x,Math.max(0,(img.naturalWidth*f*z-w)/2))
      y=clamp(y,Math.max(0,(img.naturalHeight*f*z-h)/2))
    }
    img.style.transform=`translate3d(${x}px,${y}px,0) scale(${z})`
    box.classList.toggle('panning',z>1)
    $('scale').textContent=Number(z.toFixed(1))+'×'
    $('minus').disabled=$('reset').disabled=z===1
    $('plus').disabled=z===10
  }
  const zero={x:0,y:0}
  function zoom(value,from=zero,to=from){
    const next=Math.max(1,Math.min(10,value))
    x=to.x+(x-from.x)*next/z
    y=to.y+(y-from.y)*next/z
    z=next;draw()
  }
  function pos(e){
    const r=box.getBoundingClientRect()
    return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}
  }
  function pair(){
    const [a,b=a]=points.values()
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  box.onpointerdown=e=>{
    if(e.button!==0||points.size>=2)return
    box.setPointerCapture(e.pointerId)
    const p=pos(e)
    points.set(e.pointerId,p)
    tap=points.size===1?{...p,time:e.timeStamp}:null
    if(!tap){lastTap=0;pinch={origin:pair(),z,x,y}}
  }
  box.onpointermove=e=>{
    if(!points.has(e.pointerId))return
    const old=pair(),p=pos(e)
    points.set(e.pointerId,p)
    const now=pair()
    if(tap&&Math.hypot(p.x-tap.x,p.y-tap.y)>5)tap=null
    if(points.size===2){
      x=pinch.x;y=pinch.y;z=pinch.z
      zoom(z*now.d/pinch.origin.d,pinch.origin,now)
    }else zoom(z,old,now)
  }
  box.onpointerup=e=>{
    if(!points.delete(e.pointerId))return
    if(tap&&e.timeStamp-tap.time<400){
      if(z===1)zoom(2.5,tap,zero)
      else if(lastTap&&e.timeStamp-lastTap<320)zoom(1)
      else zoom(z,tap,zero)
      lastTap=e.timeStamp
    }
    tap=null
  }
  box.onpointercancel=box.onlostpointercapture=e=>{if(points.delete(e.pointerId))tap=null}
  box.addEventListener('wheel',e=>{
    e.preventDefault()
    if(!safari)zoom(z*Math.exp(clamp(-e.deltaY*(e.deltaMode?0.07:e.ctrlKey?0.014:0.003),0.6)),pos(e))
  },{passive:false})
  // Safari trackpad gestures. Touchscreens already use two pointer events.
  box.addEventListener('gesturestart',e=>{e.preventDefault();safari=z})
  box.addEventListener('gesturechange',e=>{
    e.preventDefault()
    if(safari&&points.size===0)zoom(safari*e.scale,Number.isFinite(e.clientX)?pos(e):zero)
  })
  box.addEventListener('gestureend',e=>{e.preventDefault();safari=0})
  $('plus').onclick=()=>zoom(z*1.5)
  $('minus').onclick=()=>zoom(z/1.5)
  $('reset').onclick=()=>zoom(1)
  $('expand').onclick=()=>{
    const wide=frame.classList.toggle('wide')
    $('expand').textContent=wide?'閉じる':'全画面'
    $('expand').setAttribute('aria-pressed',wide)
    for(const el of document.querySelectorAll('header,main > :not(#stage)'))el.inert=wide
    box.focus({preventScroll:true});draw()
  }
  frame.onkeydown=e=>{
    if(e.key==='Escape'&&frame.classList.contains('wide'))$('expand').click()
    else if(e.key==='+'||e.key==='=')zoom(z*1.5)
    else if(e.key==='-')zoom(z/1.5)
    else if(e.key==='0')zoom(1)
    else if(e.key.startsWith('Arrow')){
      x+=e.key==='ArrowLeft'?45:e.key==='ArrowRight'?-45:0
      y+=e.key==='ArrowUp'?45:e.key==='ArrowDown'?-45:0
      draw()
    }else return
    e.preventDefault()
  }
  const observer=new ResizeObserver(draw)
  observer.observe(box)
  img.onload=draw
  return {reset(){fit=x=y=lastTap=0;zoom(1)},destroy(){observer.disconnect();document.querySelector('header').inert=false}}
}
function play(q){
  const help=matchMedia('(pointer:coarse)').matches?'タップ・ピンチで拡大、ドラッグで移動。':'クリック・ホイールで拡大、ドラッグで移動。'
  const hintKey='hint:'+key(q)+':'+(q.rev||0)
  let pin,used=Math.min(read(hintKey)||0,q.hints.length),i=1
  $('main').innerHTML=`<div id="questionHead"><div class="row">
    <div class="identity"><b>${code(q)}</b>${q.id==='demo'?'':'<small>'+date(q)+'　'+difficulty(q)+'</small>'}</div>
    <button id="link">共有</button>
    ${isMine(q)?'<button id="more" aria-label="問題の編集・削除">編集</button>':''}
    </div></div>
    ${q.intro?'<div class="words" style="margin:10px 0;padding:4px 12px;border-left:3px solid var(--sea)">'+esc(q.intro)+'</div>':''}
    <div id="stage">
      <div id="lens" tabindex="0" aria-label="問題写真の拡大と移動"><img id="photo" draggable="false" alt="問題写真"></div>
      <div id="zoomBar"><button id="minus" aria-label="縮小">−</button><span id="scale">1×</span><button id="plus" aria-label="拡大">＋</button>
      <button id="reset">全体</button><button id="expand" aria-pressed="false">全画面</button></div></div>
    <div id="guess" hidden class="map playmap"></div>
    <div class="row" id="tools"><button id="next">次の写真</button><button id="hint">ヒント</button></div>
    <div id="clues" hidden class="notice"></div>
    <p id="how" class="muted" style="margin-top:12px">${help}</p>
    <div class="actions"><button id="toggle" class="primary">地図を開く →</button><button hidden class="primary" disabled id="send">ここで回答</button></div>
    ${answerFor(q)?'<button class="plain" id="previous">前回の結果を見る →</button>':''}
    ${q.id==='demo'?'<small>Photo · Tokumeigakarinoaoshima / CC0</small>':
      '<section class="community"><div id="records"></div><section id="discussion"></section></section>'}`
  if($('previous'))$('previous').onclick=()=>go('result/'+q.id)
  if(q.id!=='demo'){manage(q);discussion(q,true);leaderboard(q)}
  $('link').onclick=()=>share(q)
  activeViewer=photoViewer()
  function show(){
    activeViewer.reset()
    $('photo').src=image(q,i);$('next').hidden=q.count===1;$('next').textContent=i+' / '+q.count+'　次へ'
  }
  show()
  $('next').onclick=()=>{i=i%q.count+1;show()}

  function hints(){
    $('hint').disabled=used===q.hints.length;$('hint').textContent=q.hints.length?'ヒント '+used+'/'+q.hints.length+(used<q.hints.length?'（−100点）':''):'ヒントなし'
    $('clues').hidden=!used;$('clues').innerHTML=q.hints.slice(0,used).map((h,j)=>`${j+1}. ${esc(h)}`).join('<br>')
  }
  hints();$('hint').onclick=()=>{used++;save(hintKey,used);hints()}
  $('toggle').onclick=()=>{
    const open=$('guess').hidden
    $('stage').hidden=$('tools').hidden=open;$('guess').hidden=$('send').hidden=!open
    $('toggle').textContent=open?'← 写真に戻る':'地図を開く →'
    $('toggle').classList.toggle('primary',!open)
    $('how').textContent=open?'地図をタップしてピンを置き、ドラッグで調整できます。':help
    if(open){if(!map)makeMap('guess',p=>{pin=p;$('send').disabled=false});else map.invalidateSize()}
  }
  $('send').onclick=()=>{
    if(!pin||!confirm(q.id==='demo'?'この位置で回答しますか？':player+' として回答しますか？初回の得点と回答ピンは自動公開されます。'))return
    const a={lat:pin.lat,lng:pin.lng,d:distance(q,pin),used}
    if(q.id!=='demo')Object.assign(a,{name:player,rev:q.rev||0,pending:true,key:key(q),token:crypto.randomUUID()})
    save(key(q),a)
    history.pushState(null,'','#result/'+q.id);map.remove();map=null;activeViewer?.destroy();activeViewer=null;result(q,a)
  }
}
function result(q,a){
  window.scrollTo(0,0)
  if(a)a.d=distance(q,a)
  const [n,u]=fmt(a?.d||0)
  $('main').innerHTML=`<div class="panel"><div class="score"><span class="tag">PHOTO GUESSER　/　${code(q)}</span>
    <img src="${image(q,1)}" alt="問題写真" style="display:block;width:100%;height:clamp(120px,25dvh,245px);object-fit:contain;margin:12px auto 16px;border-radius:12px;background:#112628">
    ${a?`正解までの距離<br><strong>${n}</strong> <b>${u}</b><br>
    <b class="points">${score(a.d,a.used)} 点</b>
    ${a.used?'<small>ヒント '+a.used+'つ（−'+Math.min(score(a.d),100*a.used)+'点）</small>':''}`:'みんなの回答'}</div>
    <div class="actions resultActions"><button id="share">${a?'結果を共有':'問題に戻る'}</button><button class="primary" onclick="go('list')">次の問題へ</button></div>
    ${a?'<button class="plain" id="privacy">スクショ用に結果だけ表示</button>':''}
    <div id="detail">
      <div class="row"><h2>${esc(q.place)}</h2><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=${q.lat},${q.lng}">Google マップ ↗</a></div>
      <small><b style="color:#b83926">● 正解</b>　${a?'<b style="color:#165ea0">● あなた</b>　':''}<b style="color:#087957">● みんな</b></small>
      <div class="map" id="answer"></div><div id="people"></div>
      ${q.note?'<aside class="afterword"><b>'+esc(q.author)+' のあとがき</b><p class="words">'+esc(q.note)+'</p></aside>':''}
      <small role="status" id="sync">${a?.repeat?'再挑戦のためランキングには初回の記録を表示します。':''}</small><button id="retry" hidden>再送する</button>
      <div id="records"></div>${q.id==='demo'?'':'<section id="discussion"></section>'}
    </div></div>`
  if(q.id!=='demo')$('detail').insertAdjacentHTML('afterbegin','<div id="feedback"></div><button class="plain" onclick="go(\'map\')">制覇マップを見る →</button>')
  const showPins=resultMap(q,a)
  leaderboard(q,a,showPins)
  if(q.id!=='demo')discussion(q)
  $('share').onclick=a?()=>share(q,'正解まで '+n+' '+u+'！'):()=>go('q/'+q.id)
}
async function encode(file,size,limit){
  const img=new Image(),url=URL.createObjectURL(file)
  try{
    img.src=url;await img.decode()
    const c=document.createElement('canvas')
    let ratio=Math.min(1,size/Math.max(img.width,img.height))
    for(let i=0;i<6;i++){
      c.width=Math.max(1,Math.round(ratio*img.width));c.height=Math.max(1,Math.round(ratio*img.height))
      c.getContext('2d').drawImage(img,0,0,c.width,c.height)
      const data=c.toDataURL('image/jpeg',.85).split(',')[1]
      if(data&&data.length<=limit)return data
      ratio*=.78
    }
    throw Error()
  }finally{URL.revokeObjectURL(url)}
}
async function photoData(item){
  if(item.data)return item.data
  const res=await fetch(item.url)
  if(!res.ok)throw Error()
  const bytes=new Uint8Array(await res.arrayBuffer())
  let data=''
  for(let j=0;j<bytes.length;j+=16384)data+=String.fromCharCode(...bytes.subarray(j,j+16384))
  item.data=btoa(data)
  return item.data
}
function maskEditor(items,remove){
  const preview=$('preview'),panel=$('maskPanel'),canvas=$('maskCanvas'),ctx=canvas.getContext('2d')
  const boxes=items.map(item=>item.boxes)
  let current=0,img=new Image(),drag,revision=0
  panel.hidden=true
  preview.innerHTML=items.map((item,i)=>`<div><button type="button" class="pickPhoto" aria-label="${i+1}枚目を黒塗り"><img alt="" src="${esc(item.preview||item.url||'data:image/jpeg;base64,'+item.data)}"><span>${i+1}枚目${item.boxes.length?' • '+item.boxes.length+'か所':''}</span></button>
    <button type="button" class="discard" aria-label="${i+1}枚目を外す">× 外す</button></div>`).join('')
  const buttons=[...preview.querySelectorAll('.pickPhoto')]
  preview.querySelectorAll('.discard').forEach((b,i)=>b.onclick=()=>remove(i))
  function paint(extra){
    ctx.drawImage(img,0,0)
    ctx.fillStyle='#000'
    for(const b of boxes[current])ctx.fillRect(...b)
    if(extra)ctx.fillRect(...extra)
    $('undoMask').disabled=!boxes[current].length
  }
  function update(){
    paint()
    const b=buttons[current]
    b.querySelector('img').src=items[current].preview=boxes[current].length?canvas.toDataURL('image/jpeg',.8):img.src
    b.querySelector('span').textContent=(current+1)+'枚目'+(boxes[current].length?' • '+boxes[current].length+'か所':'')
  }
  async function select(i){
    const r=++revision
    const next=new Image()
    try{
      next.src='data:image/jpeg;base64,'+await photoData(items[i])
      await next.decode()
    }catch{if(buttons[i].isConnected)toast('写真を開けませんでした');return}
    if(r!==revision||!buttons[i].isConnected)return
    current=i;img=next;drag=null
    canvas.width=img.width;canvas.height=img.height
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
    panel.hidden=false;paint()
  }
  buttons.forEach((b,i)=>b.onclick=()=>select(i))
  $('undoMask').onclick=()=>{boxes[current].pop();update()}
  $('maskDone').onclick=()=>{panel.hidden=true;buttons.forEach(b=>b.setAttribute('aria-pressed',false))}
  function xy(e){
    const r=canvas.getBoundingClientRect()
    return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]
  }
  function rectangle(e){
    const [x,y]=xy(e),[a,b]=drag.start
    const l=Math.floor(Math.min(x,a)),t=Math.floor(Math.min(y,b))
    return [l,t,Math.ceil(Math.max(x,a))-l,Math.ceil(Math.max(y,b))-t]
  }
  canvas.onpointerdown=e=>{
    if(drag||e.button!==0)return
    canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,start:xy(e)}
  }
  canvas.onpointermove=e=>{if(drag?.id===e.pointerId)paint(rectangle(e))}
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    const rect=rectangle(e)
    if(rect[2]>1&&rect[3]>1)boxes[current].push(rect)
    drag=null;update()
  }
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId){drag=null;paint()}}
  // Snapshot edits before encoding. Never send the preview or the original files.
  return async ()=>{
    if(drag)throw Error()
    const edits=boxes.map(a=>a.slice()),photos=[]
    for(const [i,item] of items.entries()){
      const data=await photoData(item)
      if(!edits[i].length){photos.push(data);continue}
      const source=new Image()
      source.src='data:image/jpeg;base64,'+data
      await source.decode()
      const c=document.createElement('canvas')
      c.width=source.width;c.height=source.height
      const g=c.getContext('2d')
      g.drawImage(source,0,0);g.fillStyle='#000'
      for(const b of edits[i])g.fillRect(...b)
      const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'))
      c.width=c.height=1
      if(!blob)throw Error()
      photos.push(await encode(blob,2200,1800000))
    }
    const thumb=await encode(new Blob([Uint8Array.from(atob(photos[0]),s=>s.charCodeAt(0))],{type:'image/jpeg'}),480,250000)
    return {photos,thumb}
  }
}
function autoPlace(){
  const field=$('place'),status=$('geoStatus')
  let auto='',revision=0
  field.oninput=()=>{auto='';status.textContent=''}
  return async p=>{
    const id=++revision
    if(field.value&&field.value!==auto)return
    field.value=auto=''
    if(!p){status.textContent='';return}
    status.textContent='地名を確認中…'
    try{
      const mod=await import('https://esm.sh/@geolonia/open-reverse-geocoder?bundle')
      const lookup=mod.openReverseGeocoder||mod.default.openReverseGeocoder
      const a=await lookup([p.lng,p.lat])
      if(!a?.city)throw Error()
      if(!field.isConnected||id!==revision||field.value)return
      field.value=auto=a.prefecture+a.city
      status.textContent='自動入力しました。施設名なども追記できます。'
    }catch{
      if(id===revision&&!field.value)status.textContent='地名を取得できません。手入力してください。'
    }
  }
}
function create(old){
  let pin,prepare,autoPin=false,changed=false,loading=false
  const items=Array.from({length:old?.count||0},(_,i)=>({url:image(old,i+1),boxes:[]}))
  const title=old?'変更を保存':'問題を公開する'
  $('main').innerHTML=`<form class="panel" id="form">
  <span class="tag">${old?'EDIT · '+code(old):'NEW QUESTION'}</span><h1>${old?'問題を編集':'写真を出題する'}</h1>
  <label for="files">同じ場所から撮った写真 <span id="photoCount"></span></label>
  <input id="files" type="file" multiple accept="image/*">
  <small id="photoStatus" role="status">写真を追加できます。1枚目が表紙です。写真を押すと黒塗りできます。</small>
  <div id="preview"></div>
  <section id="maskPanel" hidden><div class="row"><b>黒塗り（任意）</b><button type="button" id="undoMask">1つ戻す</button><button type="button" id="maskDone">完了</button></div>
  <p><small>写真の上を斜めにドラッグして隠します。上の写真を選ぶと再編集できます。</small></p>
  <canvas id="maskCanvas"></canvas></section>
  <label for="level">難易度</label>
  <select id="level"><option value="0">自動（みんなの記録から集計）</option>
    ${['とても簡単','簡単','ふつう','難しい','とても難しい'].map((label,i)=>`<option value="${i+1}">${'★'.repeat(i+1)+'☆'.repeat(4-i)}　${label}</option>`).join('')}</select>
  <label for="intro">出題者のひとこと（任意）</label><textarea id="intro" rows="2" maxlength="500" placeholder="写真と一緒に、回答前から表示されます"></textarea>
  <label>正解の位置</label><p id="coords" class="muted">地図をタップしてピンを置いてください。</p>
  <div class="map" id="pick"></div>
  <label for="place">正解の地名</label><input id="place" placeholder="例　秋田県横手市 横手駅西口" maxlength="120" required><small id="geoStatus" role="status"></small><br><small>国内の市区町村を自動入力 · Geolonia / 国土数値情報（行政区域）</small>
  <label for="hint1">ヒント（任意）</label>${[1,2,3].map(i=>`<input id="hint${i}" maxlength="160" placeholder="ヒント ${i}">`).join('')}
  <label for="note">解説・あとがき（任意）</label><textarea id="note" rows="4" maxlength="1500" placeholder="撮影時の話や、推理の手がかりなど"></textarea><small>アプリでは回答後に表示されます。</small>
  <div class="notice">写真・地名・正解座標はGitHubで一般公開され、履歴に残ります。写真の位置情報などのメタデータは取り除きます。</div>
  <button class="primary" id="post" disabled>${title}</button>
  ${old?'<button type="button" id="remove">問題を削除</button>':''}</form>`
  $('level').value=String(old?.level||0)
  const ready=()=>{$('post').disabled=!pin||!items.length||loading||busy}
  const lookup=autoPlace()
  const point=makeMap('pick',p=>{pin=p;autoPin=false;lookup(p);$('coords').textContent=p.lat.toFixed(6)+', '+p.lng.toFixed(6)+'　ピンを移動して調整できます';ready()})
  if(old){
    $('files').required=false
    $('intro').value=old.intro||'';$('place').value=old.place;$('note').value=old.note||''
    old.hints.forEach((v,i)=>$('hint'+(i+1)).value=v)
    if(point){const p=L.latLng(old.lat,old.lng);map.setView(p,16);point(p);pin=p}
    $('remove').onclick=()=>removeQuestion(old)
  }
  const input=$('files'),preview=$('preview'),status=$('photoStatus')
  function redraw(){
    $('photoCount').textContent=items.length+' / 5枚'
    input.disabled=items.length>=5
    status.textContent=items.length?'1枚目が表紙です。写真を押すと黒塗りできます。':'写真を1〜5枚選んでください。'
    prepare=maskEditor(items,i=>{
      if(loading||busy)return
      items.splice(i,1);changed=true;redraw()
    })
    if(point&&(!pin||autoPin)){
      const p=items.find(item=>item.gps)?.gps
      if(p){map.setView(p,16);point(p);autoPin=true}
      else if(autoPin){
        point.clear();pin=null;autoPin=false;lookup(null)
        $('coords').textContent='地図をタップしてピンを置いてください。'
      }
    }
    ready()
  }
  redraw()
  input.onchange=async()=>{
    const files=[...input.files]
    input.value=''
    if(!files.length||loading||busy)return
    if(items.length+files.length>5)return toast('追加できるのはあと'+(5-items.length)+'枚です')
    loading=input.disabled=preview.inert=true;ready()
    status.textContent='写真を準備中…'
    try{
      const added=[]
      for(const f of files){
        const data=await encode(f,2200,1800000)
        let gps
        if(point&&!old&&window.exifr){
          const pos=await exifr.gps(f).catch(()=>null)
          if(pos&&Number.isFinite(pos.latitude)&&Number.isFinite(pos.longitude))gps=L.latLng(pos.latitude,pos.longitude)
        }
        added.push({data,gps,boxes:[]})
      }
      if(!preview.isConnected)return
      items.push(...added);changed=true
    }catch{toast('写真を開けません。JPEGまたはPNGでお試しください。')}
    finally{loading=preview.inert=false;if(preview.isConnected)redraw()}
  }
  $('form').onsubmit=async e=>{
    e.preventDefault()
    if(!pin||!items.length||loading||busy)return
    const val=id=>$(id).value.trim()
    const author=player,place=val('place')
    if(!author||!place)return toast('地名を入力してください')
    if(!confirm(old?'変更を公開します。正解地点を動かすと共有ピンは再採点し、非公開の記録は修正前として残します。以前の写真もGitHub履歴に残ります。':'写真と正解位置を一般公開します。よろしいですか？'))return
    busy=true;ready();e.target.inert=true;$('post').textContent='公開中…'
    try{
      const {photos,thumb}=changed||items.some(item=>item.boxes.length)?await prepare():{}
      if(!e.target.isConnected)return
      const body={id:old?.id,rev:old?.rev||0,action:old?'edit':'create',level:Number(val('level')),intro:val('intro'),note:val('note'),author,place,lat:pin.lat,lng:pin.lng,hints:[1,2,3].map(i=>val('hint'+i)).filter(Boolean),photos,thumb}
      const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      const q=await res.json()
      if(!res.ok){toast(q.error||'投稿に失敗しました');return}
      if(old)list=list.map(v=>v.id===q.id?q:v);else list.unshift(q);busy=false
      location.replace('#q/'+q.id);toast(old?'変更を保存しました':'公開しました。「共有」から友達に送れます。')
    }catch{toast('通信を確認し、問題一覧に反映されたか確認してください')}
    finally{busy=false;e.target.inert=false;if($('post')){$('post').textContent=title;ready()}}
  }
}
let lastListRead=0
async function start(){
  try{localStorage.removeItem('pg:editorKey')}catch{}
  for(const url of [api,'questions.json']){
    try{
      const res=await fetch(url,{cache:'no-store'})
      if(!res.ok)continue
      const data=await res.json()
      if(Array.isArray(data)){list=data;lastListRead=Date.now();break}
    }catch{}
    if(url==='questions.json')toast('一覧を取得できません。再読み込みしてください')
  }
  window.onhashchange=render;render()
}
start()

