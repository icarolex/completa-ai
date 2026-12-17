// Teste automático: sobe o servidor e simula partidas completas via HTTP.
const { spawn } = require('child_process');
const assert = require('assert');


// banco de frases e inteligência do robô/DEU BRANCO!
const { FRASES, SOCORRO_CATEGORIAS, SOCORRO_PICANTE, categoriaDaFrase, continuacaoPara } = require('../frases');
assert.strictEqual(FRASES.length, 400, 'total de frases');
assert.strictEqual(FRASES.filter(f=>!f.a).length, 220, 'frases livres');
assert.strictEqual(FRASES.filter(f=>f.a&&!f.p).length, 80, 'frases +18 (sem picantes)');
assert.strictEqual(FRASES.filter(f=>f.p).length, 100, 'frases picantes');
assert(FRASES.filter(f=>f.p).every(f=>f.a), 'picante também é +18');
assert.strictEqual(new Set(FRASES.map(f=>f.t.toLowerCase())).size, 400, 'sem frases duplicadas');
for (const f of FRASES) {
  const cat = categoriaDaFrase(f);
  assert(SOCORRO_CATEGORIAS[cat] && SOCORRO_CATEGORIAS[cat].length >= 4, `categoria sem continuações: ${cat} (${f.t})`);
  const banco = f.p ? SOCORRO_PICANTE[cat] : SOCORRO_CATEGORIAS[cat];
  assert(banco && banco.length >= 3, `categoria sem continuações: ${cat} (${f.t})`);
  assert(banco.includes(continuacaoPara(f)), `continuação fora da categoria: ${f.t}`);
}
assert.strictEqual(categoriaDaFrase({t:'O pior nome para um cachorro é...'}), 'nome');
assert.strictEqual(categoriaDaFrase({t:'Fui demitido porque no primeiro dia eu...'}), 'eu');
assert.strictEqual(categoriaDaFrase({t:'Minha avó esconde na bolsa dela...'}), 'coisa');
console.log('— banco de frases (400, sendo 100 picantes) e continuações por categoria OK');

const PORT = 34567;
const BASE = `http://127.0.0.1:${PORT}`;
const dormir = ms => new Promise(r=>setTimeout(r,ms));

async function post(rota, corpo){
  const r = await fetch(BASE+rota,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo)});
  const dados = await r.json().catch(()=>({}));
  assert(r.ok, `${rota} falhou: ${JSON.stringify(dados)}`);
  return dados;
}
async function estado(s){
  const r = await fetch(`${BASE}/api/estado?codigo=${s.codigo}&jogadorId=${s.jogadorId}&token=${s.token}`);
  assert(r.ok,'estado falhou'); return r.json();
}
async function esperarFase(s, fase, limiteMs=30000){
  const fim=Date.now()+limiteMs;
  while(Date.now()<fim){ const e=await estado(s); if(e.fase===fase) return e; await dormir(200); }
  throw new Error(`fase ${fase} não chegou (atual: ${(await estado(s)).fase})`);
}
const acao = (s,nome,extra={}) => post('/api/acao',{...s,acao:nome,...extra});
// simula o celular conectado (SSE), igual ao uso real
async function conectar(s){
  const r = await fetch(`${BASE}/api/eventos?codigo=${s.codigo}&jogadorId=${s.jogadorId}&token=${s.token}`);
  assert(r.ok,'SSE falhou');
  const leitor = r.body.getReader();
  (async()=>{ try{ while(true){ const {done}=await leitor.read(); if(done) break; } }catch(e){} })();
  await dormir(150);
}

async function partidaNormal(){
  console.log('— partida normal (3 humanos, 4 rodadas)');
  const host = await post('/api/criar',{apelido:'Alex',avatar:'raposa',rodadas:4,tempo:30,adulto:false});
  const bia = await post('/api/entrar',{codigo:host.codigo,apelido:'Bia',avatar:'coruja'});
  const caio = await post('/api/entrar',{codigo:host.codigo,apelido:'Caio',avatar:'sapo'});
  const todos=[host,bia,caio];
  for(const s of todos) await conectar(s);
  await acao(host,'iniciar');
  for(let rodada=1; rodada<=4; rodada++){
    const e = await esperarFase(host,'escrever');
    assert.strictEqual(e.duelo,false);
    assert(e.frase && e.frase.endsWith('...'), 'frase inacabada');
    if(rodada===1){ const b=await acao(host,'branco'); assert(b.texto.length>3,'DEU BRANCO sorteia texto'); }
    for(const [i,s] of todos.entries())
      await acao(s,'resposta',{texto:`...resposta absurda ${rodada}-${i}`,socorro:false});
    const v = await esperarFase(host,'votar');
    assert.strictEqual(v.respostas.length,3,'3 respostas anônimas');
    // rodada 1: Bia e Caio votam no Alex (unanimidade), Alex vota na Bia
    const alvoDe = async (s, texto) => (await estado(s)).respostas.find(r=>r.texto===texto).id;
    if(rodada===1){
      await acao(bia,'voto',{alvo:await alvoDe(bia,`...resposta absurda 1-0`)});
      await acao(caio,'voto',{alvo:await alvoDe(caio,`...resposta absurda 1-0`)});
      await acao(host,'voto',{alvo:await alvoDe(host,`...resposta absurda 1-1`)});
    } else {
      for(const [i,s] of todos.entries()){
        const est=await estado(s);
        await acao(s,'voto',{alvo:est.respostas.find(r=>!r.sua).id});
      }
    }
    const r = await esperarFase(host,'revelar');
    assert.strictEqual(r.resultado.length,3,'revelação com 3 autores');
    if(rodada===1){
      const alex=r.resultado.find(x=>x.autor==='Alex');
      assert.strictEqual(alex.votos,2); assert.strictEqual(alex.unanimidade,true);
      assert.strictEqual(alex.pontos,300,'2 votos (200) + unanimidade (100)');
      console.log('  unanimidade e pontos OK');
    }
    await acao(host,'proxima');
  }
  const p = await esperarFase(host,'podio');
  assert.strictEqual(p.ranking.length,3,'pódio com 3 jogadores');
  assert(p.ranking[0].pontos>=p.ranking[1].pontos,'ranking ordenado');
  console.log('  pódio:', p.ranking.map(j=>`${j.apelido} ${j.pontos}`).join(' · '));
  await acao(host,'revanche');
  assert.strictEqual((await estado(host)).fase,'lobby','revanche volta ao lobby');
}

async function partidaDuelo(){
  console.log('— Modo Duelo (2 humanos + 2 robôs infiltrados, 4 rodadas)');
  const host = await post('/api/criar',{apelido:'Alex',avatar:'raposa',rodadas:4,tempo:30,adulto:true});
  const bia = await post('/api/entrar',{codigo:host.codigo,apelido:'Bia',avatar:'panda'});
  await conectar(host); await conectar(bia);
  await acao(host,'iniciar');
  let e = await esperarFase(host,'escrever');
  assert.strictEqual(e.duelo,true,'duelo ligado');
  assert.strictEqual(e.jogadores.length,4,'2 humanos + 2 infiltrados');
  const nomes=e.jogadores.map(j=>j.apelido);
  assert(nomes.includes('Robô Zé')&&nomes.includes('Robô Maria'),'infiltrados: '+nomes.join(', '));
  for(let rodada=1; rodada<=4; rodada++){
    e = await esperarFase(host,'escrever');
    await acao(host,'resposta',{texto:`...resposta do Alex ${rodada}`,socorro:false});
    await acao(bia,'resposta',{texto:`...resposta da Bia ${rodada}`,socorro:false});
    const v = await esperarFase(host,'votar',30000);
    assert.strictEqual(v.respostas.length,4,'4 opções (2 humanos + 2 robôs)');
    const idPorTexto=async(s,t)=>(await estado(s)).respostas.find(r=>r.texto===t).id;
    // cada um vota na resposta do parceiro e acerta o palpite
    await acao(host,'voto',{alvo:await idPorTexto(host,`...resposta da Bia ${rodada}`),
      palpite:await idPorTexto(host,`...resposta da Bia ${rodada}`)});
    await acao(bia,'voto',{alvo:await idPorTexto(bia,`...resposta do Alex ${rodada}`),
      palpite:await idPorTexto(bia,`...resposta do Alex ${rodada}`)});
    const r = await esperarFase(host,'revelar');
    assert.strictEqual(r.resultado.length,4,'revelação mostra os robôs também');
    assert(r.resultado.some(x=>x.autor==='Robô Zé'),'Robô Zé revelado');
    const bonusEsperado = rodada===4?100:50;
    for(const p of r.palpites){ assert.strictEqual(p.acertou,true,'palpite certo');
      assert.strictEqual(p.bonus,bonusEsperado,`bônus do palpite rodada ${rodada}`); }
    const alex=r.resultado.find(x=>x.autor==='Alex');
    assert.strictEqual(alex.pontos, rodada===4?200:100,'voto recebido (dobro na última)');
    await acao(host,'proxima');
  }
  const p = await esperarFase(host,'podio');
  assert.strictEqual(p.ranking.length,4,'pódio do duelo com 4');
  // Alex: votos 100*3+200=500, palpites 50*3+100=250 → 750. Bia igual.
  assert.strictEqual(p.ranking[0].pontos,750,'pontuação final do duelo');
  console.log('  pódio duelo:', p.ranking.map(j=>`${j.apelido} ${j.pontos}`).join(' · '));
  await acao(host,'revanche');
  const lobby=await estado(host);
  assert.strictEqual(lobby.jogadores.length,2,'infiltrados saem na revanche');
}

async function partidaSolo(){
  console.log('— teste sozinho (1 humano + 2 robôs do lobby)');
  const host = await post('/api/criar',{apelido:'Alex',avatar:'gato',rodadas:4,tempo:30,adulto:false});
  await conectar(host);
  await acao(host,'robo'); await acao(host,'robo');
  await acao(host,'iniciar');
  for(let rodada=1; rodada<=4; rodada++){
    await esperarFase(host,'escrever');
    await acao(host,'resposta',{texto:`...sozinho mas absurdo ${rodada}`,socorro:rodada===1});
    const v=await esperarFase(host,'votar');
    assert.strictEqual(v.respostas.length,3,'robôs respondem');
    await acao(host,'voto',{alvo:v.respostas.find(r=>!r.sua).id});
    const r=await esperarFase(host,'revelar');
    assert.strictEqual(r.resultado.length,3,'robôs votam e revelam');
    await acao(host,'proxima');
  }
  const p=await esperarFase(host,'podio');
  assert.strictEqual(p.ranking.length,3);
  console.log('  pódio solo:', p.ranking.map(j=>`${j.apelido} ${j.pontos}`).join(' · '));
}

async function partidaPicante(){
  console.log('— modo 🔥 PICANTE (1 humano + 2 robôs, só frases picantes)');
  const picantes = new Set(FRASES.filter(f=>f.p).map(f=>f.t));
  const host = await post('/api/criar',{apelido:'Alex',avatar:'raposa',rodadas:4,tempo:30,modo:'picante'});
  await conectar(host);
  const lobby = await estado(host);
  assert.strictEqual(lobby.modo,'picante','estado mostra modo picante');
  await acao(host,'robo'); await acao(host,'robo');
  await acao(host,'iniciar');
  for(let rodada=1; rodada<=4; rodada++){
    const e = await esperarFase(host,'escrever');
    assert.strictEqual(e.modo,'picante');
    assert(picantes.has(e.frase), `frase fora do banco picante: ${e.frase}`);
    if(rodada===1){ const b=await acao(host,'branco');
      const fraseObj = FRASES.find(f=>f.t===e.frase);
      assert(SOCORRO_PICANTE[categoriaDaFrase(fraseObj)].includes(b.texto),'DEU BRANCO picante combina'); }
    await acao(host,'resposta',{texto:`...resposta quente ${rodada}`,socorro:false});
    const v = await esperarFase(host,'votar');
    assert.strictEqual(v.respostas.length,3,'robôs respondem no picante');
    await acao(host,'voto',{alvo:v.respostas.find(r=>!r.sua).id});
    await esperarFase(host,'revelar');
    await acao(host,'proxima');
  }
  const p = await esperarFase(host,'podio');
  assert.strictEqual(p.ranking.length,3);
  console.log('  pódio picante:', p.ranking.map(j=>`${j.apelido} ${j.pontos}`).join(' · '));
}

async function main(){
  const servidor = spawn('node',['server.js'],{cwd:__dirname+'/..',
    env:{...process.env,PORT:String(PORT),BOT_MS:'150'},stdio:'pipe'});
  try{
    for(let i=0;i<50;i++){ try{ const r=await fetch(BASE+'/'); if(r.ok) break; }catch(e){} await dormir(200); }
    const pagina = await (await fetch(BASE+'/')).text();
    assert(pagina.includes('Completa Aí'),'página inicial carrega');
    console.log('— página inicial OK');
    const qr = await (await fetch(BASE+'/api/qr?codigo=TEST')).text();
    assert(qr.includes('<svg'),'QR Code gera SVG');
    console.log('— QR Code OK');
    await partidaNormal();
    await partidaDuelo();
    await partidaSolo();
    await partidaPicante();
    console.log('\n✅ TODOS OS TESTES PASSARAM');
  } finally { servidor.kill(); }
}
main().catch(e=>{ console.error('\n❌ TESTE FALHOU:',e.message); process.exit(1); });
