// Load before CSS so the saved theme appears on the first frame.
(() => {
  const root=document.documentElement;
  const get=key=>{try{return localStorage.getItem('218.'+key)}catch{return null}};
  const save=(key,value)=>{try{localStorage.setItem('218.'+key,value)}catch{}};
  root.dataset.theme=get('theme')==='light'?'light':'dark';
  root.dataset.rail=get('rail')==='closed'?'closed':'open';
  document.addEventListener('DOMContentLoaded',()=>{
    const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
    const theme=$('#theme'), rail=$('#rail'), mobile=matchMedia('(max-width: 820px)');
    function themeName(){
      theme.title='Switch to '+(root.dataset.theme==='dark'?'light':'dark')+' mode';
      theme.setAttribute('aria-label',theme.title);
    }
    const showSnapshot=()=>{
      if(location.hash==='#account'&&$('#account'))$('#account').open=true;
    };
    showSnapshot();
    window.addEventListener('hashchange',showSnapshot);
    themeName();
    theme.onclick=()=>{
      root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';
      save('theme',root.dataset.theme);
      themeName();
    };
    const opener=$('.top [data-toggle-rail]');
    function renderRail(){
      const open=mobile.matches?root.hasAttribute('data-menu'):root.dataset.rail==='open';
      rail.inert=!open;
      $('.surface').inert=mobile.matches&&open;
      opener.setAttribute('aria-expanded',String(open));
      if(mobile.matches&&open)rail.querySelector('.mobile').focus();
    }
    function closeRail(){
      if(!root.hasAttribute('data-menu'))return;
      root.removeAttribute('data-menu');renderRail();opener.focus();
    }
    mobile.addEventListener('change',()=>{root.removeAttribute('data-menu');renderRail()});
    all('[data-toggle-rail]').forEach(button=>button.onclick=()=>{
      if(mobile.matches){
        if(root.hasAttribute('data-menu'))return closeRail();
        root.setAttribute('data-menu','');
      }else{
        root.dataset.rail=root.dataset.rail==='open'?'closed':'open';save('rail',root.dataset.rail);
      }
      renderRail();
    });
    renderRail();
    const palette=$('#palette'),input=palette.querySelector('input'),tools=all('#palette a');
    let active=0, matches=tools;
    const highlight=()=>{
      for (const a of tools)a.classList.toggle('highlight',a===matches[active]);
      matches[active]?.scrollIntoView({block:'nearest'});
      palette.querySelector('p').hidden=Boolean(matches.length);
    };
    input.oninput=()=>{
      const str=input.value.trim().toLowerCase();
      for(const a of tools)a.hidden=!a.textContent.toLowerCase().includes(str);
      matches=tools.filter(a=>!a.hidden);active=0;highlight();
    };
    const open=()=>{
      if(palette.open)return palette.close();
      closeRail();
      palette.showModal();input.value='';input.oninput();input.focus();
    };
    if (!/Mac|iPhone|iPad/.test(navigator.platform))$('.jump kbd').textContent='Ctrl K';
    $('[data-command]').onclick=open;
    $('[data-close-command]').onclick=()=>palette.close();
    palette.addEventListener('click',event=>{if(event.target===palette)palette.close()});
    input.addEventListener('keydown',event=>{
      if(!matches.length)return;
      if(event.key==='Enter'){event.preventDefault();return matches[active].click()}
      if(!['ArrowDown','ArrowUp'].includes(event.key))return;
      event.preventDefault();
      active=(active+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length;highlight();
    });
    all('[data-command-text]').forEach(button=>button.onclick=async()=>{
      const icon=button.innerHTML;
      try{await navigator.clipboard.writeText(button.dataset.commandText);button.textContent='Copied'}
      catch{const r=document.createRange();r.selectNodeContents(button.previousElementSibling);const s=getSelection();s.removeAllRanges();s.addRange(r);button.textContent='Selected'}
      setTimeout(()=>{button.innerHTML=icon},1600);
    });
    const queue=$('#queue'), pager=$('#pager'), controls=all('[data-view]');
    let focus=get('view')==='focus', position=0;
    function display(delta=0){
      const size=queue.childElementCount;
      position=Math.min(Math.max(0,position+delta),Math.max(size-1,0));
      queue.classList.toggle('focused',focus);
      Array.from(queue.children).forEach((el,i)=>el.hidden=focus&&i!==position);
      controls.forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.view==='focus')===focus)));
      if(controls.length)controls[0].parentElement.hidden=!size;
      pager.hidden=!focus||!size;
      pager.querySelector('span').textContent=(position+1)+' of '+size;
      $('[data-prev]').disabled=!position;
      $('[data-next]').disabled=position>=size-1;
    }
    if(queue){
      controls.forEach(b=>b.onclick=()=>{
        focus=b.dataset.view==='focus';save('view',b.dataset.view);display();
      });
      $('[data-prev]').onclick=()=>display(-1);
      $('[data-next]').onclick=()=>display(1);
      new MutationObserver(()=>display()).observe(queue,{childList:true});
      display();
    }
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape')closeRail();
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open();return}
      if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||$('dialog[open]')||root.hasAttribute('data-menu')||
          e.target.closest('input,textarea,select,[contenteditable]')||!focus||!queue)return;
      if(['j','k','ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();display(e.key==='j'||e.key==='ArrowRight'?1:-1);
      }
    });
    for(const element of all('[data-profile]'))element.onchange=()=>{location.href=element.value};
    for(const graph of all('[data-history]')){
      const values=JSON.parse(graph.dataset.history);
      const guide=graph.querySelector('.guide'), plot=graph.querySelector('svg'), readout=graph.querySelector('output');
      let n=values.length-1;
      function inspect(i){
        n=Math.max(0,Math.min(i,values.length-1));
        const x=1000*n/(values.length-1);
        guide.setAttribute('x1',x);guide.setAttribute('x2',x);
        graph.classList.add('inspecting');
        readout.textContent=values[n];
      }
      plot.addEventListener('pointermove',ev=>{
        const r=plot.getBoundingClientRect();
        inspect(Math.round((ev.clientX-r.left)/r.width*(values.length-1)));
      });
      plot.addEventListener('pointerleave',()=>graph.classList.remove('inspecting'));
      plot.addEventListener('blur',()=>graph.classList.remove('inspecting'));
      plot.addEventListener('keydown',e=>{
        if(!['ArrowRight','ArrowLeft'].includes(e.key))return;
        e.preventDefault();inspect(n+(e.key==='ArrowRight'?1:-1));
      });
    }
  });
})();
