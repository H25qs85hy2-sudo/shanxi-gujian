import './entry-jiwang.css';

const plate = (name: string, alt: string) =>
  `<img src="${import.meta.env.BASE_URL}study/jiwangmiao/${name}.webp" alt="${alt}" decoding="async">`;

// 图版只使用本殿参数模型。题记另作释文，模型中没有复原墨迹。
export function wireJiwang(root: HTMLElement) {
  const fig = root.querySelector<HTMLElement>('.bp-banner-sketch');
  const story = root.querySelector<HTMLElement>('.bp-stories article:first-child');
  if (!fig || !story) return;
  const sketch = fig.querySelector('img')!;
  const note = fig.querySelector('figcaption')!;
  const original = note.textContent;
  const frame = plate('frame','厅堂梁架，前后乳栿标为朱色');
  const pair = `<span>${plate('post','柱头两跳华栱')}柱头 · 双杪</span><span>${plate('between','补间一跳华栱、二跳下昂')}补间 · 单杪单下昂</span>`;
  const site = `<span class="jw-site">${plate('site','揭开屋面，定位前檐明间下平槫')}<i aria-hidden="true"></i></span>`;
  function switcher(host: HTMLElement, title: string, names: string[], draw: (i:number)=>void) {
    const rail = document.createElement('div');
    rail.className = 'jw-cues';
    rail.setAttribute('role','group');
    rail.ariaLabel = title;
    let index = -1;
    const show = (i:number) => {
      if (i === index) return;
      index = i;
      buttons.forEach((b,k)=>b.ariaPressed = String(k===i));
      host.dataset.view=String(i);
      draw(i);
    };
    const buttons = names.map((name,i)=>{
      const b=document.createElement('button');
      b.type='button';
      b.textContent=name;
      b.onclick=()=>show(i);
      b.onkeydown=e=>{
        const n = e.key==='ArrowRight' ? (i+1)%names.length : e.key==='ArrowLeft' ? (i+names.length-1)%names.length : e.key==='Home' ? 0 : e.key==='End' ? names.length-1 : -1;
        if(n<0)return;
        e.preventDefault();
        buttons[n].focus({preventScroll:true});
        show(n);
      };
      rail.append(b);
      return b;
    });
    host.append(rail);
    show(0);
    return {rail,show};
  }
  fig.classList.add('jw-hero');
  fig.parentElement!.querySelector('.bp-banner-in')!.append(fig);
  const open = document.createElement('button');
  open.type='button';
  open.className='jw-open';
  const views = ['全殿线稿','厅堂梁架','两朵铺作'];
  const captions = [original,'模型示意 · 朱色为前后乳栿','模型示意 · 朱色为两跳'];
  const gallery = [`<span class="jw-drawing">${sketch.outerHTML}</span>`,frame,`<span class="jw-pair">${pair}</span>`];
  open.innerHTML = gallery.map(content=>`<span class="jw-slide">${content}</span>`).join('')+'<small>放大看 ↗</small>';
  sketch.replaceWith(open);
  const slides=[...open.querySelectorAll<HTMLElement>('.jw-slide')];
  const hero=switcher(fig,'殿前与构架',views,i=>{
    slides.forEach((v,k)=>v.inert=k!==i);
    open.ariaLabel='放大看'+views[i];
    note.textContent=captions[i];
  });
  fig.prepend(hero.rail);
  open.onclick=()=>{
    const modal=document.createElement('dialog');
    modal.className='jw-large';
    modal.innerHTML='<header><strong></strong><button type="button" aria-label="收起图版">收起 ×</button></header><div class="jw-enlarged"></div><p></p>';
    const zoom=switcher(modal,'放大图版',views,i=>{
      modal.querySelector('strong')!.textContent=views[i];
      modal.querySelector('.jw-enlarged')!.innerHTML=gallery[i];
      modal.querySelector('p')!.textContent=captions[i];
    });
    zoom.show(Number(fig.dataset.view));
    modal.ariaLabel='万荣稷王庙大殿模型示意';
    modal.querySelector('button')!.onclick=()=>modal.close();
    modal.onclose=()=>{
      hero.show(Number(modal.dataset.view));
      modal.remove();
      open.focus({preventScroll:true});
    };
    document.body.append(modal);
    modal.showModal();
  };

  story.classList.add('jw-story');
  const panel=document.createElement('figure');
  panel.innerHTML=`<div class="jw-pages">
    <div>${site}</div>
    <div class="jw-script"><span>天聖元年</span><small>北宋 · 1023 年</small></div>
    <div>${frame}</div>
  </div><figcaption aria-live="polite"></figcaption>`;
  story.prepend(panel);
  panel.querySelectorAll('img').forEach(img=>img.loading='lazy');
  const pages=[...panel.querySelectorAll<HTMLElement>('.jw-pages > div')];
  const notes=['明间下平槫下方的襻间枋 · 方位示意','题记释文 · 排印，非原迹','一缝四柱，前后用乳栿 · 模型示意'];
  const cues=switcher(panel,'随文辨读题记',['题记位置','读四字','看梁架'],i=>{
    pages.forEach((v,k)=>v.inert=k!==i);
    panel.querySelector('figcaption')!.textContent=notes[i];
  });
  const [first,second]=story.querySelectorAll<HTMLElement>('.bp-story-text p:not(.bp-story-n)');
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  let last=0,raf=0;
  const follow=()=>{
    raf=0;
    if(still.matches)return;
    const line = innerHeight * (innerWidth<=760 ? .65 : .39);
    const i=second.getBoundingClientRect().top<line?2:first.getBoundingClientRect().top<line?1:0;
    if(i!==last){last=i;cues.show(i)}
  };
  const queue=()=>raf ||= requestAnimationFrame(follow);
  new IntersectionObserver(([e])=>{
    if(e.isIntersecting){addEventListener('scroll',queue,{passive:true});queue()}
    else removeEventListener('scroll',queue);
  }).observe(story);
  addEventListener('resize',queue);
}
