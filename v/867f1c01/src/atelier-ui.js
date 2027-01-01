// Журнал, мастерская и свёртки остаются рядом с письмами. Закрытие возвращает
// на исходную карточку, специальные заказы запускает только main.
import { T } from './util.js';
import { DESIGNER_FABRICS, DESIGNER_COLORS, DESIGNER_PRINTS, CLIENTS, byId } from './data.js';
import { paintPrint } from './atelier-print.js';
import { roomPreview, seatSample, setRoom } from './atelier-room.js';
import { atelier as A } from './core.js';
import { shell } from './shell.js';

const TEXT = {
  album: {ru:'Журнал',en:'Journal'}, room:{ru:'Ателье',en:'Studio'}, dye:{ru:'Ткани',en:'Prints'},
  mine:{ru:'Моё ателье',en:'My studio'}, close:{ru:'Закрыть',en:'Close'},
  design:{ru:'Создать ткань на завтра',en:'Design tomorrow’s print'},
  package:{ru:'Ткань готова! Развернуть',en:'Unwrap your fabric!'},
  waiting:{ru:'Мой свёрток на завтра',en:'Tomorrow’s parcel'},
  ready:{ru:'Новый заказ на твою ткань',en:'A commission for your print'},
  style:{ru:'Обставить ателье',en:'Decorate your studio'},
  gift:{ru:'Подарок за заказ №{1}',en:'Gift for order #{1}'},
  pick:{ru:'Выбери цвет мебели',en:'Choose a furniture colour'},
  matching:{ru:'Пуф, консоль и зеркало',en:'A stool, a vanity and a mirror'},
  install:{ru:'Поставить бесплатно',en:'Add for free'},
  postpone:{ru:'Позже',en:'Later'},
  roomDone:{ru:'Ателье готово!',en:'Your studio is ready!'},
  fittings:{ru:'Здесь будут проходить все примерки.',en:'Every fitting will take place here.'},
  compare:{ru:'Было',en:'Before'},
  compareEnd:{ru:'Стало',en:'After'},
  signSoon:{ru:'После заказа №{1} ты сможешь дать ателье имя.',en:'Name your studio after order #{1}.'},
  signNow:{ru:'Дать ателье имя',en:'Name your studio'},
  clientsNext:{ru:'К следующей клиентке',en:'Next client'},
  retry:{ru:'Загрузить ещё раз',en:'Try loading again'},
  one:{ru:'Ещё одно платье до обложки!',en:'One more dress to the cover!'},
  issue:{ru:'Коллекция {1} · {2} из {3}',en:'Collection {1} · {2} of {3}'},
  debut:{ru:'Выбрать обложку',en:'Pick your cover'},
  shoot:{ru:'Съёмка в Саду фонариков',en:'Lantern Garden shoot'},
  reward:{ru:'Подарок за коллекцию',en:'Collection reward'},
  after:{ru:'После {1} платьев',en:'After {1} dresses'},
  garden:{ru:'Сад фонариков',en:'Lantern Garden'},
  club:{ru:'Интерьер «Сапфир»',en:'Sapphire interiors'},
  choose:{ru:'Коснись снимка для обложки',en:'Tap a photo for your cover'},
  next:{ru:'Следующая коллекция',en:'Next collection'}, prev:{ru:'Предыдущая коллекция',en:'Previous collection'},
  free:{ru:'Забрать бесплатно',en:'Claim for free'}, furnish:{ru:'Оформить за {1} монет',en:'Upgrade for {1} coins'},
  change:{ru:'Сохранить оформление',en:'Save changes'}, done:{ru:'Ателье обновлено!',en:'Studio updated!'},
  need:{ru:'Не хватает монет · {1}',en:'Coins needed · {1}'},
  sign:{ru:'Название на вывеске',en:'Name on the sign'}, custom:{ru:'Изменить интерьер',en:'Restyle my studio'},
  styles:[{ru:'Роза',en:'Rose'},{ru:'Изумруд',en:'Emerald'},{ru:'Сапфир',en:'Sapphire'}],
  adStyle:{ru:'Открыть сапфир за видео',en:'Watch to unlock Sapphire'},
  level:{ru:'Уровень {1} из {2}',en:'Level {1} of {2}'}, coin:{ru:'{1} монет',en:'{1} coins'},
  title:{ru:'Авторская ткань',en:'My signature print'}, fabric:{ru:'Цвет',en:'Colour'}, pattern:{ru:'Узор',en:'Pattern'},
  send:{ru:'Заказать бесплатно',en:'Order for free'}, plus:{ru:'Вторая ткань за видео',en:'Second print for a video'},
  extra:{ru:'Выбрать вторую ткань',en:'Design a second print'}, extraInfo:{ru:'Первый рулон бесплатный. Второй — за видео.',en:'First roll free. Watch a video for an extra roll.'},
  soon:{ru:'Доставим завтра',en:'Arriving tomorrow'}, open:{ru:'Развязать ленту',en:'Untie the ribbon'},
  delivered:{ru:'Посылка для тебя',en:'A parcel for you'}, unwrapped:{ru:'Теперь на твоей полке',en:'Now on your shelf'},
  order:{ru:'Сшить для {1}',en:'Sew for {1}'}, clients:[{ru:'Юны',en:'Yuna'},{ru:'Айрис',en:'Iris'},{ru:'Амары',en:'Amara'}],
  stitch:{ru:'К особому заказу',en:'Special order'}, later:{ru:'Сначала закончи начатое платье',en:'Finish your current dress first'},
  before:{ru:'Выбери цвет и узор. Завтра клиентка попросит платье из этой ткани.',en:'Pick a colour and pattern. Tomorrow a client will ask for a dress in your print.'},
  stored:{ru:'Свёрток останется на столе, пока ты его не откроешь.',en:'Your parcel will wait here until you open it.'},
  duplicate:{ru:'Эта ткань уже в заказе',en:'This print is already on order'},
  new:{ru:'Создать ещё одну ткань',en:'Design another print'},
  cancelled:{ru:'Видео не завершено. Попробуй ещё раз.',en:'Video incomplete. Try again.'},
  toGame:{ru:'Вернуться к игре',en:'Back to the game'},
};
const names = ['album','room','dye'];
const AD = { room:'ad_rewarded_atelier_style', roll:'ad_rewarded_atelier_roll' };
const base = 'Twirl';
const cloth = id => byId(DESIGNER_FABRICS, id);
function el(tag, cls, ...children) {
  const x = document.createElement(tag); x.className = 'at-' + cls;
  x.append(...children.filter(c => c != null)); return x;
}
const block = (cls,...nodes) => el('div', cls, ...nodes);
const note = msg => el('p','note',msg);
const title = msg => el('h2','title',msg);
const canvas = (w,h) => Object.assign(el('canvas','art'), {width:w, height:h});
const print = (id,w=160,h=160) => { const c=canvas(w,h); paintPrint(c,id);return c; };
const img = url => Object.assign(el('img','image'), {src:url,alt:''});
const colour = (x, v) => { x.style.setProperty('--sw',v); return x; };
const select = (x, on) => { x.setAttribute('aria-pressed',String(on));return x; };
const pips = (n,total) => block('pips', ...Array.from({ length:total }, (_,i) => el('i',i<n?'dot filled':'dot')));
const stamp = () => block('seal','T');
const icon = (id) => {
  const ns='http://www.w3.org/2000/svg', s=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
  const icons={
    dye:'M3 8h18v4H3z M5 12v9h14v-9M12 8v13M12 8Q1 7 6 3q4-2 6 5Q23 7 18 3q-4-2-6 5Z',
    room:'M2 9l2-6h16l2 6a3 3 0 0 1-5 2q-2.5 3-5 0-2.5 3-5 0a3 3 0 0 1-5-2ZM4 13v8h16v-8M9 21v-6h6v6',
    album:'M4 3h7l1 2 1-2h7v16h-7l-1 2-1-2H4zM12 5v16M7 7h2M7 10h2M15 7h2M15 10h2',
    play:'M4 4h16v16H4zM10 9l5 3-5 3z', back:'M15 5l-7 7 7 7', forward:'M9 5l7 7-7 7', close:'M6 6l12 12M18 6 6 18'
  };
  s.setAttribute('viewBox','0 0 24 24'); s.setAttribute('aria-hidden','true');path.setAttribute('d',icons[id]);s.append(path);return s;
};
export function createAtelier({root,read,write,photo,day,advance,sound}) {
  let modal, page, exit, tab, index, look, colourId, pattern, extra, editing, name, style, stage, busy=false;
  let nextAfterTour = false;
  const exposed = new Set();
  const dayState = () => A.parcel(read(),day());
  const btn = (cls, action, ...kids) => {
    const b=el('button',cls,...kids); b.type='button';
    b.addEventListener('pointerdown',e=>e.stopPropagation());
    b.addEventListener('click',e=>{ e.stopPropagation(); if (busy) return; sound('tap'); action(); });
    return b;
  };
  const nav = (dir,label,action) => { const b=btn('arrow',action,icon(dir));b.setAttribute('aria-label',T(label));return b; };
  function offer(place) {
    if (!shell.ads.ready(place)) return false;
    if (!exposed.has(place)) { exposed.add(place); shell.ads.offered(place); }
    return true;
  }
  async function commit(change, event, ad, tag='') {
    if (busy) return false;
    if (ad) {
      busy=true; modal.classList.add('at-wait');
      const ok=await shell.ads.watch(ad);
      busy=false;modal?.classList.remove('at-wait');
      if (!ok) { page?.prepend(note(T(TEXT.cancelled)));return false; }
    }
    const before=read(), after=change(before);
    if (before===after) { if(ad) shell.ads.owe(ad);draw();return false; }
    write(after);shell.event(event,{tag,param1:after.count});
    sound('perfect');refresh();return true;
  }
  function focus() {
    const s=read(), x=A.state(s), issue=A.issue(s);
    if(dayState()==='ready')return ['dye',TEXT.package];
    if(A.introduction(s))return ['room',TEXT.style];
    if(x.level===2 && A.roomReady(s) && s.count===A.rooms[2].at)return ['room',TEXT.signNow];
    if(s.count===issue.start+A.size)return ['album',TEXT.debut];
    if(issue.filled===A.size-1)return ['album',TEXT.one];
    if(x.briefs.length)return ['dye',TEXT.ready];
    if(A.roomReady(s))return ['room',TEXT.style];
    if(dayState()==='free')return ['dye',TEXT.design];
    return x.pending.length ? ['dye',TEXT.waiting] : ['album',TEXT.mine];
  }
  function packet(ids) {
    return block('box',...ids.map(i=>print(i,380,320)),block('band'),stamp());
  }
  function paintButton(b) {
    const s=read(), volume=A.issue(s), [key,line]=b.classList.contains('at-desk')&&A.state(s).pending.length?['dye',dayState()==='ready'?TEXT.package:TEXT.waiting]:focus();
    b.replaceChildren(block('emblem',icon(key)),block('prompt',
      el('small','progress', T(volume.title)+' · '+volume.filled+'/'+A.size,pips(volume.filled,A.size)),
      el('strong','call',T(line))),icon('forward'));
    b.classList.toggle('at-arrived',dayState()==='ready');
    const pending=A.state(s).pending;
    if (pending.length && b.classList.contains('at-desk')) b.append(block('delivery',packet(pending)));
  }
  function refresh() {
    const x=A.state(read());setRoom({...x,name:x.name||base});
    for(const b of root.querySelectorAll('.at-entry'))paintButton(b);
  }
  function entry(mode, launch) {
    if(!A.available(read()))return null;
    const b=btn('entry at-'+mode,()=>open(launch,mode==='desk'&&A.state(read()).pending.length?'dye':focus()[0]));paintButton(b);return b;
  }
  function close(action) {
    if (busy || !modal) return false;
    if (tab==='intro' && A.introduction(read())) {
      write(A.deferIntro(read()));
      shell.event('atelier_intro',{tag:'later',param1:read().count});
    }
    if (!action && nextAfterTour) action='next';
    nextAfterTour=false;
    modal.remove();modal=null;page=null;root.classList.remove('at-expanded');
    refresh();if(action)exit(action);return true;
  }
  function init() {
    index=A.current(read());look=null;
    const x=A.state(read());editing=false;name=x.name||base;style=x.style;
    const pick=DESIGNER_FABRICS.find(f=>f.palette<3 && !x.pending.includes(f.id) && !x.briefs.includes(f.id) && !read().opened.includes(f.id))
      || DESIGNER_FABRICS.find(f=>f.palette<3 && !x.pending.includes(f.id) && !x.briefs.includes(f.id));
    colourId=pick?.palette||0;pattern=pick?.print||0;extra=false;stage='';
  }
  function open(launch, initial=focus()[0], slot, advanceOnClose=false) {
    if(modal || !A.available(read()))return;
    nextAfterTour=advanceOnClose;
    exit=launch;tab=initial==='room' && A.introduction(read())?'intro':initial;
    init();if (slot!=null)index=Math.floor(slot/A.size);exposed.clear();
    modal=el('section','modal');modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
    root.append(modal);root.classList.add('at-expanded');draw();shell.event('atelier_open',{tag:tab,param1:read().count});
  }
  function draw() {
    if(!modal)return;
    if(tab==='intro')return tour();
    const s=read(),x=A.state(s);
    const tabs=block('tabs',...names.map(n=>{
      const b=select(btn('tab',()=>{ if(tab!==n){tab=n;init();draw();} },icon(n),T(TEXT[n])),tab===n);
      if ((n==='room'&&A.roomReady(s))||(n==='dye'&&(dayState()==='ready'||x.briefs.length))) b.append(el('i','badge'));
      return b;
    }));
    page=block('page');
    modal.replaceChildren(block('bar',el('b','brand',x.name||base),block('money',T(TEXT.coin,s.coins)),nav('close',TEXT.close,()=>close())),tabs,page);
    const contents={album:journal,room:room,dye:dye};
    contents[tab](s,x);
    page.append(btn('link at-back',()=>close(),T(TEXT.toGame)));
  }
  // Одно действие за раз. До подтверждения меняется только превью.
  function tour() {
    const host=modal, scene=canvas(945,1460), art=block('view',scene);
    const kicker=el('small','intro-kicker',T(TEXT.gift,A.rooms[1].at));
    const heading=title(T(TEXT.mine)), top=block('intro-head',kicker,heading);
    const later=btn('later',()=>close(),T(TEXT.postpone));
    const compare=btn('compare',()=>showBefore(!before),T(TEXT.compare));
    compare.hidden=true;
    art.append(top,later,compare);
    const panel=block('intro-panel'), choices=block('sets');
    let picked=-1,before=false,confirmed=false,revision=0;
    const apply=btn('main',install,T(TEXT.install));apply.disabled=true;
    for(let i=0;i<2;i++){
      const sample=canvas(240,214);
      seatSample(sample,i);
      const b=select(btn('set',()=>pick(i),sample,el('b','finish',T(TEXT.styles[i]))),false);
      b.style.setProperty('--sw',i?'#136b5c':'#ad405c');
      choices.append(b);
    }
    const prompt=title(T(TEXT.pick));
    panel.append(prompt,note(T(TEXT.matching)),choices,apply);
    page=block('page at-intro',art,panel);host.replaceChildren(page);
    roomPreview(scene,{level:1},0);
    function showBefore(was) {
      before=was;
      compare.textContent=T(was?TEXT.compareEnd:TEXT.compare);
      if (!confirmed) apply.disabled=was;
      render();
    }
    async function render() {
      const rev=++revision;
      if(!confirmed)apply.disabled=true;
      const ok=await roomPreview(scene,{level:before?1:2,style:picked},0);
      if(modal!==host || tab!=='intro' || rev!==revision)return;
      if(!confirmed) {
        apply.disabled=before;
        apply.textContent=T(ok?TEXT.install:TEXT.retry);
        compare.hidden=!ok;
        apply.classList.toggle('at-retry',!ok);
      }
      if(ok && !before){
        art.classList.remove('arranged');void art.offsetWidth;art.classList.add('arranged');
      }
    }
    function pick(i) {
      if(confirmed)return;
      picked=i;
      [...choices.children].forEach((b,j)=>select(b,j===i));
      choices.classList.add('picked');
      showBefore(false);
    }
    async function install() {
      if(confirmed || before || picked<0)return;
      if(apply.classList.contains('at-retry'))return render();
      apply.disabled=true;
      if(!await commit(s=>A.furnish(s,2,picked,''),'atelier_room',null,'2'))return;
      if(host!==modal || tab!=='intro')return;
      confirmed=true;later.remove();
      kicker.textContent=T(TEXT.styles[picked]);heading.textContent=T(TEXT.roomDone);
      art.classList.add('installed');
      const next=btn('main',()=>close(),T(nextAfterTour?TEXT.clientsNext:TEXT.toGame));
      const design=btn('link',()=>{tab='dye';init();draw();},icon('dye'),T(TEXT.design));
      panel.replaceChildren(title(T(TEXT.fittings)),note(T(TEXT.signSoon,A.rooms[2].at)),next,design);
      shell.event('atelier_intro',{tag:'installed',param1:picked});
    }
  }
  function journal(s,x) {
    const v=A.issue(s,index), j=look??v.lead, current=v.cards[j];
    const prev=nav('back',TEXT.prev,()=>{index--;look=null;draw();});
    const next=nav('forward',TEXT.next,()=>{index++;look=null;draw();});
    prev.disabled=!index;next.disabled=index>=A.current(s);
    page.append(block('heading',prev,block('center',el('small','kicker',T(TEXT.issue,index+1,v.filled,A.size)), title(T(v.title))),next));
    const src=photo(current,index*A.size+j);
    const cover=block('cover',src ? img(src):stamp(),block('mast',x.name||base),block('caption',T(v.title)));
    const strip=block('strip',...v.cards.map((a,k)=>{
      const url=photo(a,index*A.size+k);
      const b=select(btn('thumb',()=>{look=k;write(A.cover(read(),index,k));draw();},url?img(url):String(k+1)),k===j);
      b.disabled=!a&&!url;b.setAttribute('aria-label',T(TEXT.issue,index+1,k+1,A.size));return b;
    }));
    page.append(cover,strip,note(T(v.filled===4?TEXT.one:TEXT.choose)));
    const prize=v.gift?cloth(v.gift):null;
    page.append(block('prize',prize?print(prize.id):stamp(),block('prize-copy',
      el('small','kicker',T(v.done?TEXT.reward:TEXT.after,v.start+A.size)),
      el('b','prize-name',prize?T(prize.name)+(index===0?' + '+T(TEXT.garden):''):T(TEXT.club)))));
    if(A.lanterns(s)&&current&&!s.draft)page.append(btn('main',()=>close({shoot:current.id,slot:v.start+j}),T(TEXT.shoot)));
  }
  function room(s,x) {
    const level=editing?x.level:Math.min(A.rooms.length,x.level+1), item=A.rooms[level-1], locked=level>x.level&&s.count<item.at;
    page.append(el('small','kicker',T(TEXT.level,level,A.rooms.length)),title(T(item.title)));
    const c=canvas(720,920);page.append(block('frame',c),pips(level,A.rooms.length));
    const preview=()=>roomPreview(c,{level,style,name:A.label(name)||base});
    preview();
    if(level>=3){
      const input=el('input','name');input.value=name;input.maxLength=16;input.placeholder=base;input.setAttribute('aria-label',T(TEXT.sign));
      input.addEventListener('input',()=>{name=input.value;preview();});
      page.append(el('label','sign',T(TEXT.sign),input));
    }
    page.append(block('styles',...TEXT.styles.map((txt,i)=>{
      const chip=colour(el('i','swatch'),['#b95a70','#218379','#404f9f'][i]);
      return select(btn('choice',()=>{style=i;draw();},chip,T(txt),i===2&&!x.royal?icon('play'):null),i===style);
    })));
    const price=level>x.level?item.cost:0, needsAd=style===2&&!x.royal, canBuy=!locked && price<=s.coins;
    const action=btn('main',async()=>{
      if(await commit(p=>A.furnish(p,level,style,name,needsAd),'atelier_room',needsAd?AD.room:null,String(level))){
        editing=true;draw();page.prepend(note(T(TEXT.done)));
      }
    },locked?T(TEXT.after,item.at):!canBuy?T(TEXT.need,price-s.coins):needsAd?T(TEXT.adStyle):level===x.level?T(TEXT.change):price?T(TEXT.furnish,price):T(TEXT.free));
    action.disabled=!canBuy||needsAd&&!offer(AD.room);
    if(needsAd&&price&&canBuy)page.append(note(T(TEXT.furnish,price)));
    page.append(action);
    if(x.level>=2&&x.level<A.rooms.length)page.append(btn('link',()=>{editing=!editing;style=x.style;draw();},T(editing?A.rooms[x.level].title:TEXT.custom)));
  }
  function dye(s,x) {
    const status=dayState(), id='atelier_'+colourId+pattern;
    if(status==='ready'||(x.pending.length&&!extra)){
      const ready=status==='ready';
      page.append(el('small','kicker',T(TEXT.title)),title(T(ready?TEXT.delivered:TEXT.soon)),
        block('parcel',packet(x.pending)));
      for(const i of x.pending)page.append(el('b','cloth-name',T(cloth(i).name)));
      if(ready)page.append(btn('main',async()=>{
        if(await commit(p=>A.unwrap(p,day()),'atelier_unwrap',null,x.pending.join('-'))){
          for(const i of x.pending)if(!s.opened.includes(i))shell.item(i,0,'free');
          stage='unwrapped';draw();
        }
      },T(TEXT.open)));
      else {
        page.append(note(T(TEXT.stored)));
        if(status==='extra'&&x.briefs.length<8&&offer(AD.roll))page.append(btn('link',()=>{init();extra=true;draw();},icon('play'),T(TEXT.extra)));
        if(advance)page.append(btn('dev',()=>{advance();draw();refresh();},T(globalThis.TWIRL_PREVIEW.day)));
      }
      if(!x.briefs.length||ready)return;
    }
    if(x.briefs.length&&stage!=='design'&&!extra){
      if(!x.pending.length)page.append(el('small','kicker',T(stage==='unwrapped'?TEXT.unwrapped:TEXT.title)),title(T(TEXT.ready)));
      for(const fabric of x.briefs){
        const o=A.commission(s,fabric),f=cloth(fabric),client=byId(CLIENTS,o.client);
        const pic=img(new URL('../../../a/cc7854e4/heroines/'+client.id+'/portrait.webp',import.meta.url).href);
        const cta=btn('main',()=>close({fabric}),T(TEXT.order,T(TEXT.clients[f.palette])));
        cta.disabled=!!s.draft;
        page.append(block('commission',block('sample',print(fabric,400,165),pic),el('b','cloth-name',T(f.name)),note(T(o.line)),cta));
      }
      if(s.draft)page.append(note(T(TEXT.later)));
      if(status==='free'&&x.briefs.length<9)page.append(btn('link',()=>{init();stage='design';draw();},T(TEXT.new)));
      return;
    }
    if(x.pending.length&&!extra)return;
    if(status==='wait')return;
    const f=cloth(id), used=x.pending.includes(id)||x.briefs.includes(id);
    page.append(title(T(TEXT.title)),note(T(extra?TEXT.extraInfo:TEXT.before)),
      block('sample at-bolt',print(id,520,280),el('strong','tag',T(f.name))));
    page.append(block('swatches',...DESIGNER_COLORS.slice(0,3).map((v,i)=>select(btn('choice',()=>{colourId=i;draw();},
      colour(el('i','swatch'),v.color),T(v.name)),i===colourId))));
    page.append(block('patterns',...DESIGNER_PRINTS.map((v,i)=>select(btn('choice',()=>{pattern=i;draw();},
      print('atelier_'+colourId+i,144,82),T(v.name)),i===pattern))));
    const send=btn('main',async()=>{
      if(await commit(p=>A.design(p,day(),id,extra),'atelier_design',extra?AD.roll:null,id)){ extra=false;stage='';draw(); }
    },extra?icon('play'):null,T(used?TEXT.duplicate:extra?TEXT.plus:TEXT.send));
    send.disabled=used||extra&&!offer(AD.roll);page.append(send);
    if(extra||x.briefs.length)page.append(btn('link',()=>{extra=false;stage='';draw();},T(extra?TEXT.waiting:TEXT.stitch)));
  }
  let last=day();
  const wake=()=>{ if(day()!==last){last=day();extra=false;refresh();if(tab!=='intro')draw();} };
  document.addEventListener('visibilitychange',wake);setInterval(wake,30000);
  refresh();
  return {entry,open,back:()=>close(),get visible(){return !!modal;},
    get firstGift(){return A.introduction(read()) && read().count===A.rooms[1].at;},
    gift:done=>open(done,'room',null,true)};
}
