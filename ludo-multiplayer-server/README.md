# Ludo Multiplayer Server

Servidor inicial de testes para o Ludo, com Node.js, Express e Socket.IO.

## Requisitos
- Node.js 20 ou superior
- npm

## Rodar localmente
```bash
npm install
npm start
```
Abra `http://localhost:3000` ou `http://localhost:3000/health`.

## Publicar no Render
1. Envie todos os arquivos deste projeto para o repositório GitHub.
2. No Render, escolha **New + → Web Service** e conecte `FLPx/ludo-multiplayer-server`.
3. Use:
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance type: Free (se disponível na sua conta/região)
4. Não defina uma porta manual: o Render fornece `PORT`.
5. Depois do deploy, abra `https://SEU-SERVICO.onrender.com/health`.

## Eventos Socket.IO

### Cliente → servidor
- `rooms:list:request`
- `room:create` `{ name, isPrivate }`
- `room:join` `{ name, code }`
- `room:quick-join` `{ name }`
- `room:leave`
- `room:start`
- `game:roll`
- `game:move` `{ pieceIndex }`

### Servidor → cliente
- `rooms:list`
- `room:created` `{ code, room }`
- `room:joined` `{ playerId, room }`
- `room:updated`
- `game:started` `{ room, state }`
- `game:state` `{ state, event }`
- `game:ended`
- `app:error` `{ code, message }`
- `room:quick-join:none`

## Regras / limites desta versão de teste
- As partidas exigem exatamente 4 jogadores para iniciar.
- O servidor sorteia o dado; o navegador não escolhe o resultado.
- Salas públicas e privadas ficam em memória e desaparecem quando o processo reinicia.
- Não há banco de dados, autenticação permanente ou reconexão de jogador nesta primeira versão.
- Se um jogador desconectar durante uma partida, ele fica marcado como desconectado; reconexão e retomada serão implementadas numa próxima etapa.
- Esta é a camada de servidor. O HTML atual ainda precisa ser integrado aos eventos Socket.IO para jogar online.
- Para produção, restringir `CORS_ORIGIN`, adicionar autenticação, validação/rate limit e persistência.

## Observação sobre o motor
`src/game.js` implementa a lógica de movimentação baseada no motor local fornecido para o projeto. A interface 3D existente deverá enviar `game:roll` e `game:move`, e renderizar o estado recebido em `game:state`.
