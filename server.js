// Completa Aí! — servidor do jogo (Node puro + qrcode para o QR Code)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');
const { FRASES, continuacaoPara } = require('./frases');

const PORT = process.env.PORT || 3000;
const AVATARES = ['raposa','coruja','robo','gato','sapo','panda','unicornio','cachorro'];
const NOMES_ROBO = ['Robô Zé','Robô Lili','Robô Teco','Robô Bia','Robô Rafa','Robô Nina','Robô Otto'];
const salas = new Map();

const id = () => crypto.randomBytes(8).toString('hex');
const embaralhar = a => { a=[...a]; for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
const limpar = (s,n) => String(s||'').replace(/[<>&"']/g,'').trim().slice(0,n);

function novoCodigo(){
  const letras='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let c; do { c=[...crypto.randomBytes(4)].map(b=>letras[b%letras.length]).join(''); } while(salas.has(c));
  return c;
}

function estadoPublico(sala, jogadorId){
  const agora = Date.now();
  const base = {
    codigo: sala.codigo, fase: sala.fase, rodada: sala.rodada, totalRodadas: sala.totalRodadas,
    adulto: sala.adulto, modo: sala.modo, tempoEscrita: sala.tempoEscrita, anfitriaoId: sala.anfitriaoId, duelo: !!sala.duelo,
    restanteMs: sala.prazo ? Math.max(0, sala.prazo-agora) : null,
    jogadores: sala.jogadores.map(j=>({id:j.id, apelido:j.apelido, avatar:j.avatar, pontos:j.pontos,
      robo:!!j.robo, conectado: j.robo || j.conexoes>0,
      respondeu: !!sala.respostas[j.id], votou: !!sala.votos[j.id]})),
    voce: jogadorId,
  };
  if (sala.fase==='escrever' || sala.fase==='votar' || sala.fase==='revelar') base.frase = sala.fraseAtual ? sala.fraseAtual.t : null;
  if (sala.fase==='votar') base.respostas = sala.ordemVotacao.map(rid=>{
    const r=sala.respostas[rid]; return {id:rid, texto:r.texto, sua: rid===jogadorId};
  });
  if (sala.fase==='revelar' || sala.fase==='podio') { base.resultado = sala.ultimoResultado; base.palpites = sala.ultimoPalpite; }
  if (sala.fase==='podio') base.ranking = [...sala.jogadores]
    .sort((a,b)=>b.pontos-a.pontos)
    .map(j=>({apelido:j.apelido, avatar:j.avatar, pontos:j.pontos, robo:!!j.robo}));
  return base;
}

function transmitir(sala){
  for (const j of sala.jogadores) for (const res of j.ouvintes) {
    try { res.write(`data: ${JSON.stringify(estadoPublico(sala,j.id))}\n\n`); } catch(e){}
  }
  sala.ultimaAtividade = Date.now();
}

function agendar(sala, ms, fn){
  clearTimeout(sala.timer);
  sala.prazo = Date.now()+ms;
  sala.timer = setTimeout(()=>{ try{fn();}catch(e){console.error(e);} }, ms);
}

function jogadoresAtivos(sala){ return sala.jogadores.filter(j=>j.robo || j.conexoes>0); }

function iniciarRodada(sala){
  sala.rodada++;
  sala.fraseAtual = sala.baralho.pop();
  sala.respostas = {}; sala.votos = {}; sala.palpites = {}; sala.ordemVotacao = [];
  sala.fase = 'escrever';
  agendar(sala, sala.tempoEscrita*1000, ()=>fecharEscrita(sala));
  transmitir(sala);
  // robôs respondem
  for (const j of sala.jogadores.filter(j=>j.robo)) {
    setTimeout(()=>{
      if (sala.fase!=='escrever' || sala.respostas[j.id]) return;
      sala.respostas[j.id] = { texto: continuacaoPara(sala.fraseAtual, new Set(Object.values(sala.respostas).map(r=>r.texto))), socorro:false };
      transmitir(sala); talvezFecharEscrita(sala);
    }, (Number(process.env.BOT_MS)||1500) + Math.random()*((Number(process.env.BOT_MS)||6000)));
  }
}

function talvezFecharEscrita(sala){
  const ativos = sala.jogadores.filter(j=>j.robo || j.conexoes>0 || sala.respostas[j.id]);
  if (ativos.length && ativos.every(j=>sala.respostas[j.id])) fecharEscrita(sala);
}

function fecharEscrita(sala){
  if (sala.fase!=='escrever') return;
  clearTimeout(sala.timer);
  const ids = Object.keys(sala.respostas);
  if (ids.length < 2) { revelar(sala); return; }
  sala.ordemVotacao = embaralhar(ids);
  sala.fase = 'votar';
  agendar(sala, 30000, ()=>revelar(sala));
  transmitir(sala);
  for (const j of sala.jogadores.filter(j=>j.robo && !sala.duelo)) {
    setTimeout(()=>{
      if (sala.fase!=='votar' || sala.votos[j.id]) return;
      const opcoes = sala.ordemVotacao.filter(rid=>rid!==j.id);
      if (opcoes.length) sala.votos[j.id] = opcoes[Math.floor(Math.random()*opcoes.length)];
      transmitir(sala); talvezFecharVotacao(sala);
    }, (Number(process.env.BOT_MS)||1500) + Math.random()*((Number(process.env.BOT_MS)||5000)));
  }
}

function talvezFecharVotacao(sala){
  let ativos = sala.jogadores.filter(j=>j.robo || j.conexoes>0 || sala.votos[j.id])
    .filter(j=>sala.ordemVotacao.some(rid=>rid!==j.id));
  if (sala.duelo) ativos = ativos.filter(j=>!j.robo);
  if (ativos.length && ativos.every(j=>sala.votos[j.id])) revelar(sala);
}

function revelar(sala){
  if (sala.fase==='revelar' || sala.fase==='podio') return;
  clearTimeout(sala.timer); sala.prazo = null;
  const ultima = sala.rodada >= sala.totalRodadas;
  const mult = ultima ? 2 : 1;
  const contagem = {};
  for (const [votante, alvo] of Object.entries(sala.votos)) (contagem[alvo] ||= []).push(votante);
  const totalVotantes = sala.jogadores.length - 1;
  sala.ultimoResultado = Object.keys(sala.respostas).map(rid=>{
    const autor = sala.jogadores.find(j=>j.id===rid);
    const votos = contagem[rid] || [];
    let pontos = votos.length * 100 * mult;
    const unanimidade = !sala.duelo && votos.length >= 2 && votos.length === totalVotantes;
    if (unanimidade) pontos += 100 * mult;
    if (sala.respostas[rid].socorro) pontos = Math.round(pontos/2);
    if (autor) autor.pontos += pontos;
    return { texto: sala.respostas[rid].texto, socorro: !!sala.respostas[rid].socorro,
      autor: autor ? autor.apelido : '?', avatar: autor ? autor.avatar : 'raposa',
      votos: votos.length, unanimidade, pontos,
      votantes: votos.map(v=>{const p=sala.jogadores.find(j=>j.id===v); return p?p.apelido:'?';}) };
  }).sort((a,b)=>b.votos-a.votos);
  // Modo Duelo: acertar a resposta do parceiro humano vale +50 (dobro na última)
  sala.ultimoPalpite = null;
  if (sala.duelo) {
    const humanos = sala.jogadores.filter(j=>!j.robo);
    sala.ultimoPalpite = humanos.map(h=>{
      const parceiro = humanos.find(x=>x.id!==h.id);
      const acertou = sala.palpites && parceiro && sala.palpites[h.id]===parceiro.id;
      const bonus = acertou ? 50*mult : 0;
      if (acertou) h.pontos += bonus;
      return { jogador:h.apelido, parceiro: parceiro?parceiro.apelido:'?', acertou:!!acertou, bonus };
    });
  }
  sala.fase = 'revelar';
  transmitir(sala);
  // avança sozinho depois de 20s se o anfitrião não apertar
  agendar(sala, 20000, ()=>proxima(sala));
  transmitir(sala);
}

function proxima(sala){
  if (sala.fase!=='revelar') return;
  clearTimeout(sala.timer); sala.prazo=null;
  if (sala.rodada >= sala.totalRodadas) { sala.fase='podio'; transmitir(sala); }
  else iniciarRodada(sala);
}

function comecarPartida(sala){
  const humanos = sala.jogadores.filter(j=>!j.robo);
  sala.duelo = humanos.length===2 && sala.jogadores.length===2;
  if (sala.duelo) {
    const infiltrados = [['Robô Zé','robo'],['Robô Maria','unicornio']];
    for (const [nome,avatar] of infiltrados)
      sala.jogadores.push({id:id(), token:id(), apelido:nome, avatar, pontos:0,
        robo:true, infiltrado:true, conexoes:0, ouvintes:new Set()});
  }
  sala.jogadores.forEach(j=>j.pontos=0);
  sala.rodada = 0;
  if (sala.modo==='picante') {
    // 🔥 PICANTE: só as frases picantes.
    sala.baralho = embaralhar(FRASES.filter(f=>f.p));
  } else if (sala.adulto) {
    // Sala +18 foca nas frases +18 (sem as picantes): 3 adultas para cada 1 liberada.
    const adultas = embaralhar(FRASES.filter(f=>f.a && !f.p));
    const livres = embaralhar(FRASES.filter(f=>!f.a));
    sala.baralho = [];
    while (adultas.length || livres.length) {
      for (let i=0;i<3 && adultas.length;i++) sala.baralho.push(adultas.pop());
      if (livres.length) sala.baralho.push(livres.pop());
    }
  } else {
    sala.baralho = embaralhar(FRASES.filter(f=>!f.a));
  }
  iniciarRodada(sala);
}

function acharJogador(sala, jogadorId, token){
  return sala && sala.jogadores.find(j=>j.id===jogadorId && j.token===token);
}

// ---------- HTTP ----------
const TIPOS = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};

function json(res, code, obj){
  const corpo = JSON.stringify(obj);
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
  res.end(corpo);
}
function lerCorpo(req){
  return new Promise(resolve=>{
    let d=''; req.on('data',c=>{ d+=c; if(d.length>20000) req.destroy(); });
    req.on('end',()=>{ try{resolve(JSON.parse(d||'{}'));}catch(e){resolve({});} });
  });
}

const servidor = http.createServer(async (req,res)=>{
  const url = new URL(req.url, 'http://x');
  const rota = url.pathname;
  try {
    if (rota==='/api/criar' && req.method==='POST') {
      const b = await lerCorpo(req);
      const apelido = limpar(b.apelido,16); if(!apelido) return json(res,400,{erro:'Escolha um apelido.'});
      const modo = ['menor','adulto','picante'].includes(b.modo) ? b.modo : (b.adulto?'adulto':'menor');
      const sala = { codigo:novoCodigo(), fase:'lobby', rodada:0,
        totalRodadas: b.rodadas===4?4:8, tempoEscrita: b.tempo===30?30:60,
        modo, adulto: modo!=='menor', jogadores:[], respostas:{}, votos:{}, ordemVotacao:[],
        fraseAtual:null, baralho:[], ultimoResultado:null, timer:null, prazo:null,
        ultimaAtividade:Date.now() };
      const jogador = { id:id(), token:id(), apelido,
        avatar: AVATARES.includes(b.avatar)?b.avatar:'raposa', pontos:0, conexoes:0, ouvintes:new Set() };
      sala.anfitriaoId = jogador.id;
      sala.jogadores.push(jogador);
      salas.set(sala.codigo, sala);
      return json(res,200,{codigo:sala.codigo, jogadorId:jogador.id, token:jogador.token});
    }
    if (rota==='/api/entrar' && req.method==='POST') {
      const b = await lerCorpo(req);
      const sala = salas.get(String(b.codigo||'').toUpperCase().trim());
      if (!sala) return json(res,404,{erro:'Sala não encontrada. Confira o código.'});
      if (sala.fase!=='lobby') return json(res,409,{erro:'Essa partida já começou.'});
      if (sala.jogadores.length>=8) return json(res,409,{erro:'Sala cheia (máximo 8 jogadores).'});
      const apelido = limpar(b.apelido,16); if(!apelido) return json(res,400,{erro:'Escolha um apelido.'});
      const jogador = { id:id(), token:id(), apelido,
        avatar: AVATARES.includes(b.avatar)?b.avatar:'raposa', pontos:0, conexoes:0, ouvintes:new Set() };
      sala.jogadores.push(jogador);
      transmitir(sala);
      return json(res,200,{codigo:sala.codigo, jogadorId:jogador.id, token:jogador.token});
    }
    if (rota==='/api/estado') {
      const sala = salas.get(url.searchParams.get('codigo')||'');
      const j = acharJogador(sala, url.searchParams.get('jogadorId'), url.searchParams.get('token'));
      if (!j) return json(res,404,{erro:'Sessão não encontrada.'});
      return json(res,200,estadoPublico(sala,j.id));
    }
    if (rota==='/api/eventos') {
      const sala = salas.get(url.searchParams.get('codigo')||'');
      const j = acharJogador(sala, url.searchParams.get('jogadorId'), url.searchParams.get('token'));
      if (!j) return json(res,404,{erro:'Sessão não encontrada.'});
      res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
      j.conexoes++; j.ouvintes.add(res);
      res.write(`data: ${JSON.stringify(estadoPublico(sala,j.id))}\n\n`);
      const ping = setInterval(()=>{ try{res.write(': ping\n\n');}catch(e){} }, 25000);
      req.on('close', ()=>{ clearInterval(ping); j.conexoes=Math.max(0,j.conexoes-1); j.ouvintes.delete(res); transmitir(sala); });
      transmitir(sala);
      return;
    }
    if (rota==='/api/qr') {
      const codigo = (url.searchParams.get('codigo')||'').toUpperCase();
      const base = `${req.headers['x-forwarded-proto']||'http'}://${req.headers.host}`;
      const svg = await QRCode.toString(`${base}/?sala=${codigo}`, {type:'svg', margin:1, width:320});
      res.writeHead(200, {'Content-Type':'image/svg+xml','Cache-Control':'no-store'});
      return res.end(svg);
    }
    if (rota==='/api/acao' && req.method==='POST') {
      const b = await lerCorpo(req);
      const sala = salas.get(String(b.codigo||'').toUpperCase());
      const j = acharJogador(sala, b.jogadorId, b.token);
      if (!j) return json(res,404,{erro:'Sessão não encontrada.'});
      const anfitriao = j.id===sala.anfitriaoId;
      switch(b.acao){
        case 'robo': {
          if(!anfitriao || sala.fase!=='lobby') return json(res,403,{erro:'Só o anfitrião no lobby.'});
          if(sala.jogadores.length>=8) return json(res,409,{erro:'Sala cheia.'});
          const usados = sala.jogadores.map(x=>x.apelido);
          const nome = NOMES_ROBO.find(n=>!usados.includes(n)) || 'Robô Extra';
          sala.jogadores.push({id:id(), token:id(), apelido:nome, avatar:AVATARES[sala.jogadores.length%8],
            pontos:0, robo:true, conexoes:0, ouvintes:new Set()});
          break;
        }
        case 'iniciar': {
          if(!anfitriao || sala.fase!=='lobby') return json(res,403,{erro:'Só o anfitrião pode começar.'});
          const humanos = sala.jogadores.filter(x=>!x.robo).length;
          if(!(sala.jogadores.length>=3 || humanos===2)) return json(res,409,{erro:'Precisa de 2 jogadores (Modo Duelo) ou 3+ no total (adicione robôs para testar sozinho).'});
          comecarPartida(sala); return json(res,200,{ok:true});
        }
        case 'branco': {
          if(sala.fase!=='escrever') return json(res,409,{erro:'Fora da hora.'});
          return json(res,200,{texto:continuacaoPara(sala.fraseAtual, new Set(Object.values(sala.respostas).map(r=>r.texto)))});
        }
        case 'resposta': {
          if(sala.fase!=='escrever') return json(res,409,{erro:'O tempo acabou.'});
          const texto = limpar(b.texto,60);
          if(!texto) return json(res,400,{erro:'Escreva alguma coisa.'});
          sala.respostas[j.id] = {texto, socorro:!!b.socorro};
          transmitir(sala); talvezFecharEscrita(sala);
          return json(res,200,{ok:true});
        }
        case 'voto': {
          if(sala.fase!=='votar') return json(res,409,{erro:'Fora da hora de votar.'});
          if(b.alvo===j.id) return json(res,400,{erro:'Não pode votar na própria resposta.'});
          if(!sala.ordemVotacao.includes(b.alvo)) return json(res,400,{erro:'Resposta inválida.'});
          sala.votos[j.id]=b.alvo;
          if (sala.duelo && b.palpite && b.palpite!==j.id && sala.ordemVotacao.includes(b.palpite))
            sala.palpites[j.id]=b.palpite;
          transmitir(sala); talvezFecharVotacao(sala);
          return json(res,200,{ok:true});
        }
        case 'proxima': {
          if(!anfitriao) return json(res,403,{erro:'Só o anfitrião.'});
          proxima(sala); return json(res,200,{ok:true});
        }
        case 'revanche': {
          if(!anfitriao || sala.fase!=='podio') return json(res,403,{erro:'Só o anfitrião no pódio.'});
          sala.fase='lobby'; sala.rodada=0; sala.respostas={}; sala.votos={}; sala.duelo=false;
          sala.jogadores = sala.jogadores.filter(x=>!x.infiltrado);
          sala.jogadores.forEach(x=>x.pontos=0);
          break;
        }
        default: return json(res,400,{erro:'Ação desconhecida.'});
      }
      transmitir(sala);
      return json(res,200,{ok:true});
    }
    // arquivos estáticos
    let arquivo = rota==='/' ? '/index.html' : rota;
    const caminho = path.join(__dirname,'public',path.normalize(arquivo));
    if (!caminho.startsWith(path.join(__dirname,'public')) || !fs.existsSync(caminho) || fs.statSync(caminho).isDirectory()) {
      res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}); return res.end('Não encontrado');
    }
    res.writeHead(200,{'Content-Type':TIPOS[path.extname(caminho)]||'application/octet-stream',
      'Cache-Control':'no-cache'});
    fs.createReadStream(caminho).pipe(res);
  } catch(e){ console.error(e); json(res,500,{erro:'Erro interno.'}); }
});

// limpa salas paradas há mais de 2 horas
setInterval(()=>{
  const agora=Date.now();
  for (const [codigo,sala] of salas) if (agora-sala.ultimaAtividade > 2*3600*1000) {
    clearTimeout(sala.timer); salas.delete(codigo);
  }
}, 10*60*1000);

servidor.listen(PORT, ()=>console.log(`Completa Aí! rodando na porta ${PORT}`));
