// Completa Aí! — cliente
const app = document.getElementById('app');
const AVATARES = ['raposa','coruja','robo','gato','sapo','panda','unicornio','cachorro'];
let sessao = JSON.parse(localStorage.getItem('completa-ai') || 'null');
let estado = null, fonte = null, erro = '';
let escolha = { apelido:'', avatar:'raposa', rodadas:8, tempo:60, modo:'menor', codigo:'' };
let telaAtual = '', rascunho = '', usouBranco = false, votoSel = null, palpiteSel = null;
let prazoLocal = null, relogioTimer = null;

const esc = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const avatarImg = a => (window.AVATAR_IMG||{})[AVATARES.includes(a)?a:'raposa'] || '';

// confetes de fundo
(() => {
  const cores=['#ffd400','#ff2e88','#29b6ff','#7CFC00','#ff9d00','#fff'];
  const caixa=document.getElementById('confetes');
  for(let i=0;i<36;i++){ const d=document.createElement('div'); d.className='confete';
    d.style.left=Math.random()*100+'vw'; d.style.width=(6+Math.random()*8)+'px';
    d.style.height=(8+Math.random()*10)+'px'; d.style.background=cores[i%cores.length];
    d.style.animationDuration=(7+Math.random()*9)+'s'; d.style.animationDelay=(-Math.random()*12)+'s';
    caixa.appendChild(d); }
})();

async function api(rota, corpo){
  const r = await fetch(rota,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo)});
  const dados = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(dados.erro||'Algo deu errado. Tente de novo.');
  return dados;
}
async function acao(nome, extra={}){
  try { erro=''; return await api('/api/acao',{...sessao, acao:nome, ...extra}); }
  catch(e){ erro=e.message; desenhar(true); throw e; }
}

function conectar(){
  if(fonte) fonte.close();
  fonte = new EventSource(`/api/eventos?codigo=${sessao.codigo}&jogadorId=${sessao.jogadorId}&token=${sessao.token}`);
  fonte.onmessage = ev => {
    estado = JSON.parse(ev.data);
    prazoLocal = estado.restanteMs!=null ? Date.now()+estado.restanteMs : null;
    desenhar();
  };
  fonte.onerror = async () => { // tenta reconectar / validar sessão
    try {
      const r = await fetch(`/api/estado?codigo=${sessao.codigo}&jogadorId=${sessao.jogadorId}&token=${sessao.token}`);
      if(r.status===404){ sessao=null; localStorage.removeItem('completa-ai'); estado=null; desenhar(true); }
    } catch(e){}
  };
}

function sair(){ sessao=null; estado=null; localStorage.removeItem('completa-ai');
  if(fonte) fonte.close(); desenhar(true); }

function logo(){ return `<div class="logo">COMPLETA<br>AÍ!</div>
  <p class="subtitulo">Complete a frase do jeito mais absurdo.<br>Vote na melhor. Vença.</p>`; }
function blocoErro(){ return erro?`<div class="erro">${esc(erro)}</div>`:''; }

function seletorAvatar(){
  return `<div class="avatares">${AVATARES.map(a=>
    `<button type="button" data-avatar="${a}" class="${escolha.avatar===a?'sel':''}" aria-label="${a}">
     <img src="${avatarImg(a)}" alt=""></button>`).join('')}</div>`;
}
function ligarAvatar(){
  document.querySelectorAll('[data-avatar]').forEach(b=>b.onclick=()=>{
    escolha.avatar=b.dataset.avatar;
    document.querySelectorAll('[data-avatar]').forEach(x=>x.classList.toggle('sel',x===b));
  });
}
function opcoes(nome, valores, atual){
  return `<div class="opcoes" data-opcoes="${nome}">${valores.map(([v,t])=>
    `<button type="button" data-valor="${v}" class="${String(atual)===String(v)?'sel':''}">${t}</button>`).join('')}</div>`;
}
function ligarOpcoes(){
  document.querySelectorAll('[data-opcoes]').forEach(grupo=>{
    grupo.querySelectorAll('button').forEach(b=>b.onclick=()=>{
      const nome=grupo.dataset.opcoes; let v=b.dataset.valor;
      if(nome==='rodadas'||nome==='tempo') v=Number(v);
      escolha[nome]=v;
      grupo.querySelectorAll('button').forEach(x=>x.classList.toggle('sel',x===b));
    });
  });
}

function telaInicio(){
  const salaUrl = new URLSearchParams(location.search).get('sala');
  if(salaUrl) escolha.codigo = salaUrl.toUpperCase().slice(0,4);
  app.innerHTML = `${logo()}${blocoErro()}
    <button class="btn rosa" id="ir-criar">💬 CRIAR SALA</button>
    <button class="btn azul" id="ir-entrar">+ ENTRAR COM CÓDIGO</button>
    <button class="btn amarelo" id="ir-como">COMO JOGAR ?</button>
    <div class="credito">um jogo de <b>@icarolex</b></div>`;
  document.getElementById('ir-criar').onclick=()=>{telaAtual='criar';desenhar(true);};
  document.getElementById('ir-entrar').onclick=()=>{telaAtual='entrar';desenhar(true);};
  document.getElementById('ir-como').onclick=()=>{telaAtual='como';desenhar(true);};
}

function telaComo(){
  app.innerHTML = `${logo()}<div class="cartao"><div class="faixa">COMO JOGAR</div>
  <ol class="como">
    <li>Um cria a sala e compartilha o <b>código</b> ou o <b>QR Code</b>. De 2 a 8 jogadores, sem cadastro.</li>
    <li>Aparece uma <b>frase inacabada</b>. Complete do jeito mais absurdo que conseguir!</li>
    <li>As respostas aparecem <b>anônimas e embaralhadas</b>. Vote na melhor — não vale votar na sua.</li>
    <li>Cada voto vale <b>100 pontos</b>. Se todo mundo votar na mesma, tem <b>bônus de unanimidade</b>. A última rodada vale <b>o dobro</b>!</li>
    <li>Deu branco? Aperte <b>DEU BRANCO!</b> e receba uma continuação de socorro (vale metade).</li>
    <li><b>Modo Duelo (2 jogadores):</b> 2 robôs infiltrados entram na rodada. Além de votar, tente adivinhar qual resposta é do seu parceiro: acertou, <b>+50</b>!</li>
    <li><b>🔥 PICANTE:</b> modo só para adultos, só com frases bem quentes.</li>
    <li>No fim, o maior pontuador vira o <b>Campeão do Absurdo</b> 🏆</li>
  </ol></div>
  <button class="btn rosa" id="voltar">VOLTAR</button>`;
  document.getElementById('voltar').onclick=()=>{telaAtual='inicio';desenhar(true);};
}

function telaCriar(){
  app.innerHTML = `${logo()}${blocoErro()}<div class="cartao">
    <label>Seu apelido</label>
    <input type="text" id="apelido" maxlength="16" placeholder="Ex.: Alex" value="${esc(escolha.apelido)}">
    <label>Escolha seu avatar</label>${seletorAvatar()}
    <label>Rodadas</label>${opcoes('rodadas',[[4,'4 rodadas'],[8,'8 rodadas']],escolha.rodadas)}
    <label>Tempo para escrever</label>${opcoes('tempo',[[30,'30 segundos'],[60,'60 segundos']],escolha.tempo)}
    <label>Idade da sala</label>${opcoes('modo',[['menor','Menor de idade'],['adulto','+18 liberado'],['picante','🔥 PICANTE']],escolha.modo)}
  </div>
  <button class="btn rosa" id="criar">CRIAR SALA</button>
  <button class="btn roxo" id="voltar">Voltar</button>`;
  ligarAvatar(); ligarOpcoes();
  document.getElementById('voltar').onclick=()=>{telaAtual='inicio';desenhar(true);};
  document.getElementById('criar').onclick=async ev=>{
    escolha.apelido=document.getElementById('apelido').value.trim();
    ev.target.disabled=true;
    try{ sessao=await api('/api/criar',escolha);
      localStorage.setItem('completa-ai',JSON.stringify(sessao)); erro=''; conectar();
    }catch(e){ erro=e.message; desenhar(true); }
  };
}

function telaEntrar(){
  app.innerHTML = `${logo()}${blocoErro()}<div class="cartao">
    <label>Código da sala</label>
    <input type="text" id="codigo" maxlength="4" placeholder="Ex.: BHA7" value="${esc(escolha.codigo)}"
      style="text-transform:uppercase;text-align:center;font-size:30px;font-weight:900;letter-spacing:8px">
    <label>Seu apelido</label>
    <input type="text" id="apelido" maxlength="16" placeholder="Ex.: Alex" value="${esc(escolha.apelido)}">
    <label>Escolha seu avatar</label>${seletorAvatar()}
  </div>
  <button class="btn azul" id="entrar">ENTRAR NA SALA</button>
  <button class="btn roxo" id="voltar">Voltar</button>`;
  ligarAvatar();
  document.getElementById('voltar').onclick=()=>{telaAtual='inicio';desenhar(true);};
  document.getElementById('entrar').onclick=async ev=>{
    escolha.apelido=document.getElementById('apelido').value.trim();
    escolha.codigo=document.getElementById('codigo').value.trim().toUpperCase();
    ev.target.disabled=true;
    try{ sessao=await api('/api/entrar',escolha);
      localStorage.setItem('completa-ai',JSON.stringify(sessao)); erro=''; conectar();
    }catch(e){ erro=e.message; desenhar(true); }
  };
}

function topo(){
  const e=estado;
  return `<div class="topo"><span class="sala">Sala ${esc(e.codigo)}${e.modo==='picante'?' · 🔥 PICANTE':e.adulto?' · +18':''}${e.duelo?' · DUELO':''}</span>
    <span>${e.fase==='lobby'?'Aguardando':`Rodada ${e.rodada}/${e.totalRodadas}`}</span></div>${blocoErro()}`;
}
function listaJogadores(mostrarPontos){
  return `<div class="jogadores">${estado.jogadores.map(j=>`
    <div class="jogador ${j.conectado?'':'off'}"><img src="${avatarImg(j.avatar)}" alt="">
    <span>${esc(j.apelido)}${j.robo?' 🤖':''}${j.id===estado.voce?' (você)':''}</span>
    ${mostrarPontos?`<span class="pts">${j.pontos}</span>`:''}</div>`).join('')}</div>`;
}
function relogioHtml(){
  return `<div class="relogio" id="relogio"></div><div class="barra"><i id="barra"></i></div>`;
}
function ligarRelogio(totalSeg){
  clearInterval(relogioTimer);
  const tick=()=>{
    const el=document.getElementById('relogio'), barra=document.getElementById('barra');
    if(!el||!prazoLocal) return;
    const resta=Math.max(0,Math.ceil((prazoLocal-Date.now())/1000));
    el.textContent=`⏰ ${resta}s`;
    if(barra) barra.style.width=Math.min(100,(resta/totalSeg)*100)+'%';
  };
  tick(); relogioTimer=setInterval(tick,250);
}

function telaLobby(){
  const e=estado, souAnfitriao=e.voce===e.anfitriaoId;
  const humanos=e.jogadores.filter(j=>!j.robo).length;
  app.innerHTML = `${topo()}
    <p class="aviso">Compartilhe o código ou o QR Code:</p>
    <div class="codigo">${esc(e.codigo)}</div>
    <img class="qr" src="/api/qr?codigo=${esc(e.codigo)}" alt="QR Code para entrar na sala">
    <p class="aviso">${e.jogadores.length}/8 jogadores · ${e.totalRodadas} rodadas · ${e.tempoEscrita}s para escrever${e.modo==='picante'?' · 🔥 PICANTE':e.adulto?' · +18':' · filtrado'}</p>
    ${listaJogadores(false)}
    ${souAnfitriao?`
      <button class="btn azul" id="robo" ${e.jogadores.length>=8?'disabled':''}>🤖 ADICIONAR ROBÔ (testar sozinho)</button>
      <button class="btn rosa" id="iniciar" ${!(e.jogadores.length>=3||humanos===2)?'disabled':''}>
        ${humanos===2&&e.jogadores.length===2?'⚔️ COMEÇAR DUELO (2 robôs infiltrados)':'▶️ COMEÇAR PARTIDA'}</button>
      <p class="aviso">Com 2 jogadores começa o Modo Duelo. Com 3 ou mais, o modo normal.</p>`
    :`<p class="aviso">Aguardando o anfitrião começar...</p>`}
    <button class="btn roxo" id="sair">Sair da sala</button>`;
  document.getElementById('sair').onclick=sair;
  if(souAnfitriao){
    document.getElementById('robo').onclick=()=>acao('robo').catch(()=>{});
    document.getElementById('iniciar').onclick=()=>acao('iniciar').catch(()=>{});
  }
}

function telaEscrever(){
  const e=estado, eu=e.jogadores.find(j=>j.id===e.voce);
  if(eu && eu.respondeu){
    app.innerHTML=`${topo()}${relogioHtml()}
      <div class="cartao"><div class="faixa">RESPOSTA ENVIADA!</div>
      <p class="frase">${esc(e.frase)}</p><p class="pontos"><b>•</b><b>•</b><b>•</b></p></div>
      <p class="aviso">Aguardando os outros jogadores...</p>${listaJogadores(true)}`;
    ligarRelogio(e.tempoEscrita); return;
  }
  app.innerHTML=`${topo()}${relogioHtml()}
    <div class="cartao"><div class="faixa">COMPLETE A FRASE</div>
      <p class="frase">${esc(e.frase)}</p>
      <textarea id="resposta" maxlength="60" placeholder="...escreva a continuação mais absurda!">${esc(rascunho)}</textarea>
      <div class="contador"><span id="cont">${rascunho.length}</span>/60</div>
    </div>
    <button class="btn rosa" id="enviar">ENVIAR RESPOSTA</button>
    <button class="btn amarelo" id="branco">💡 DEU BRANCO!</button>
    <p class="aviso">Sem ideias? Peça uma continuação de socorro (vale metade dos pontos).</p>`;
  ligarRelogio(e.tempoEscrita);
  const campo=document.getElementById('resposta');
  campo.oninput=()=>{ rascunho=campo.value;
    document.getElementById('cont').textContent=campo.value.length; };
  document.getElementById('branco').onclick=async()=>{
    try{ const r=await acao('branco'); rascunho=r.texto; usouBranco=true;
      campo.value=rascunho; document.getElementById('cont').textContent=rascunho.length; campo.focus();
    }catch(e){}
  };
  document.getElementById('enviar').onclick=async ev=>{
    ev.target.disabled=true;
    try{ await acao('resposta',{texto:campo.value.trim(),socorro:usouBranco}); }
    catch(e){ ev.target.disabled=false; }
  };
}

function telaVotar(){
  const e=estado, eu=e.jogadores.find(j=>j.id===e.voce);
  if(eu && eu.votou){
    app.innerHTML=`${topo()}${relogioHtml()}
      <div class="cartao"><div class="faixa">VOTO REGISTRADO!</div>
      <p class="frase">Aguardando os outros votarem...</p></div>${listaJogadores(true)}`;
    ligarRelogio(30); return;
  }
  app.innerHTML=`${topo()}${relogioHtml()}
    <div class="logo" style="font-size:40px">QUAL É A MELHOR?</div>
    <p class="aviso">${esc(e.frase)}</p>
    ${e.duelo?`<p class="aviso">⚔️ Duelo: toque no ❤️ da melhor <b>e</b> no 🔎 da que você acha que é do seu parceiro!</p>`:''}
    ${e.respostas.map(r=>`
      <div class="resposta ${votoSel===r.id?'sel':''}" data-resposta="${r.id}">
        <span>${esc(r.texto)} ${r.sua?'<span class="sua">SUA</span>':''}</span>
        ${!r.sua?`<button type="button" class="btn-acao btn-voto ${votoSel===r.id?'ativo':''}" data-voto="${r.id}" aria-label="Votar nesta resposta">♥</button>`:''}
        ${e.duelo&&!r.sua?`<button type="button" class="btn-acao btn-palpite ${palpiteSel===r.id?'ativo':''}" data-palpite="${r.id}" aria-label="Acho que é do parceiro">🔎</button>`:''}
      </div>`).join('')}
    <button class="btn rosa" id="confirmar" ${votoSel&&(!e.duelo||palpiteSel)?'':'disabled'}>
      ${e.duelo?'CONFIRMAR VOTO E PALPITE':'CONFIRMAR VOTO'}</button>`;
  ligarRelogio(30);
  document.querySelectorAll('[data-voto]').forEach(el=>el.onclick=()=>{
    votoSel=el.dataset.voto; desenhar(true); });
  document.querySelectorAll('[data-palpite]').forEach(el=>el.onclick=ev=>{
    ev.stopPropagation(); palpiteSel=el.dataset.palpite; desenhar(true); });
  document.getElementById('confirmar').onclick=async ev=>{
    ev.target.disabled=true;
    try{ await acao('voto',{alvo:votoSel,palpite:palpiteSel}); }
    catch(e){ ev.target.disabled=false; }
  };
}

function telaRevelar(){
  const e=estado, souAnfitriao=e.voce===e.anfitriaoId;
  const ultima=e.rodada>=e.totalRodadas;
  app.innerHTML=`${topo()}
    <div class="logo" style="font-size:40px">REVELAÇÃO!</div>
    <p class="aviso">${esc(e.frase)}${ultima?' · última rodada vale o dobro!':''}</p>
    ${(e.resultado||[]).map(r=>`
      <div class="cartao resultado"><img src="${avatarImg(r.avatar)}" alt="">
        <div><div class="txt">${esc(r.texto)}</div>
        <div class="meta">de <b>${esc(r.autor)}</b>${r.socorro?' · usou DEU BRANCO':''}
        · ${r.votos} voto${r.votos===1?'':'s'}${r.votantes.length?` (${r.votantes.map(esc).join(', ')})`:''}
        ${r.unanimidade?' · 🏆 UNANIMIDADE!':''}</div></div>
        <div class="ganhou">+${r.pontos}</div></div>`).join('')}
    ${(e.palpites||[]).map(p=>`<p class="aviso">${p.acertou?'🔎✅':'🔎❌'} ${esc(p.jogador)} ${p.acertou?`acertou a resposta de ${esc(p.parceiro)} (+${p.bonus})`:`não acertou a resposta de ${esc(p.parceiro)}`}</p>`).join('')}
    ${listaJogadores(true)}
    ${souAnfitriao?`<button class="btn rosa" id="proxima">${ultima?'🏆 VER O PÓDIO':'▶️ PRÓXIMA RODADA'}</button>`
      :`<p class="aviso">Aguardando o anfitrião...</p>`}`;
  if(souAnfitriao) document.getElementById('proxima').onclick=()=>acao('proxima').catch(()=>{});
}

function telaPodio(){
  const e=estado, souAnfitriao=e.voce===e.anfitriaoId;
  const r=e.ranking||[];
  const lugares=[r[1],r[0],r[2]];
  const classes=['p2','p1','p3'], numeros=['2º','1º','3º'];
  app.innerHTML=`${topo()}
    <div class="trofeu">🏆</div>
    <div class="campeao">CAMPEÃO DO ABSURDO<br>${r[0]?esc(r[0].apelido):''}</div>
    <div class="podio">${lugares.map((j,i)=>j?`
      <div class="lugar ${classes[i]}"><img src="${avatarImg(j.avatar)}" alt="">
      <div><b>${esc(j.apelido)}</b><br>${j.pontos} pts</div>
      <div class="base">${numeros[i]}</div></div>`:'<div class="lugar"></div>').join('')}</div>
    ${listaJogadores(true)}
    ${souAnfitriao?`<button class="btn rosa" id="revanche">🔁 REVANCHE (voltar ao lobby)</button>`:''}
    <button class="btn roxo" id="sair">Sair</button>`;
  document.getElementById('sair').onclick=sair;
  if(souAnfitriao) document.getElementById('revanche').onclick=()=>acao('revanche').catch(()=>{});
}

let chaveTela='';
function desenhar(forcar){
  if(!sessao || !estado){
    const tela = telaAtual||'inicio';
    if(forcar || chaveTela!==tela){
      chaveTela=tela;
      ({inicio:telaInicio,como:telaComo,criar:telaCriar,entrar:telaEntrar}[tela]||telaInicio)();
    }
    return;
  }
  const e=estado;
  const eu=e.jogadores.find(j=>j.id===e.voce);
  // chave evita apagar o que a pessoa está digitando a cada atualização
  const chave=[e.fase,e.rodada,eu&&eu.respondeu,eu&&eu.votou,
    e.fase==='lobby'||e.fase==='revelar'||e.fase==='podio' ? JSON.stringify(e.jogadores.map(j=>[j.id,j.pontos,j.conectado])) : '',
    e.fase==='votar' ? (votoSel||'')+(palpiteSel||'') : ''].join('|');
  if(!forcar && chave===chaveTela) return;
  if(chaveTela.split('|')[0]!==e.fase || chaveTela.split('|')[1]!=String(e.rodada)){
    if(e.fase==='escrever'){ rascunho=''; usouBranco=false; }
    if(e.fase==='votar'){ votoSel=null; palpiteSel=null; }
  }
  chaveTela=chave;
  ({lobby:telaLobby,escrever:telaEscrever,votar:telaVotar,revelar:telaRevelar,podio:telaPodio}[e.fase]||telaLobby)();
}

if(sessao) conectar(); else desenhar(true);
