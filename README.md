# Completa Aí! 🎉

Jogo de festa online: aparece uma frase inacabada, cada jogador completa do
jeito mais absurdo, as respostas aparecem anônimas e embaralhadas e todo
mundo vota na melhor. Quem fizer mais pontos vira o **Campeão do Absurdo**.

## Regras

- **2 a 8 jogadores**, cada um no seu celular, sem cadastro (só apelido + avatar).
- Sala com **código de 4 caracteres** e **QR Code** para entrar.
- **Modo Duelo (2 jogadores):** 2 robôs infiltrados (Robô Zé e Robô Maria)
  entram na rodada. Além de votar na melhor, cada um tenta adivinhar qual
  resposta é a do parceiro humano: acertou, **+50 pontos**.
- 4 ou 8 rodadas, 30 ou 60 segundos para escrever, limite de 60 caracteres.
- Não pode votar na própria resposta. **100 pontos por voto**, bônus de
  unanimidade **+100**, última rodada vale **o dobro**.
- Botão **DEU BRANCO!**: sorteia uma continuação de socorro (editável),
  mas a resposta vale metade dos pontos.
- **Filtro de idade** na criação da sala: modo +18 libera todas as frases;
  modo menor só usa frases filtradas.
- No lobby dá para **adicionar robôs** para testar sozinho.
- Se o celular recarregar a página, o jogador volta para a sala sozinho.

## Rodar no seu computador

Precisa do [Node.js](https://nodejs.org) instalado.

```bash
npm install
npm start
```

Abra http://localhost:3000 no navegador.

Para testar uma partida completa automaticamente (modo normal + duelo):

```bash
npm test
```

## Publicar de graça no Render (passo a passo)

O servidor precisa ficar ligado na internet para os celulares se conectarem.
O plano gratuito do Render resolve para jogar com amigos.

1. Crie uma conta gratuita em https://render.com (dá para entrar com o Google).
2. Suba esta pasta para um repositório no GitHub (pode ser privado):
   - Crie uma conta em https://github.com se ainda não tiver.
   - Crie um repositório novo chamado `completa-ai`.
   - Envie os arquivos desta pasta para ele (pelo site do GitHub:
     "uploading an existing file", arrastando tudo menos a pasta
     `node_modules`, se existir).
3. No Render, clique em **New + → Web Service** e conecte o repositório
   `completa-ai`.
4. Confira os campos (o arquivo `render.yaml` já sugere tudo):
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type / Plan:** Free
5. Clique em **Create Web Service** e espere a publicação terminar
   (alguns minutos na primeira vez).
6. O Render mostra um endereço tipo `https://completa-ai.onrender.com`.
   É esse link que você manda para os amigos jogarem!

### Limitações do plano gratuito

- O servidor **dorme após 15 minutos** sem ninguém jogando. O primeiro que
  abrir o link depois disso espera cerca de **1 minuto** para ele acordar;
  depois roda normal.
- As salas ficam só na memória: se o servidor reiniciar, as partidas em
  andamento acabam (é só criar outra sala).
- Se um dia muita gente jogar ao mesmo tempo, dá para migrar para o plano
  pago (cerca de US$ 7/mês), que não dorme.

## Estrutura

- `server.js` — servidor do jogo (salas, rodadas, votação, pontos, QR Code).
- `frases.js` — as frases inacabadas e as continuações de socorro.
  Para adicionar frases novas, é só incluir na lista (marque `a:true`
  nas que forem só para salas +18).
- `public/` — as telas do jogo (HTML, CSS, JavaScript e avatares).
- `test/partida.js` — teste automático de partida completa.
- `render.yaml` — configuração de publicação no Render.
