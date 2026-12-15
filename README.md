# Rainha da Bet

Aplicacao web em Nuxt para a plataforma Rainha da Bet, com experiencia de dashboard, autenticacao, area de jogos, mentoria, gestao de banca e fluxo de deposito integrado à Velvet.

## Tecnologias

- Nuxt 4
- Vue 3
- TypeScript
- Nuxt Icon
- Font Awesome
- Maska

## Requisitos

- Node.js 20 ou superior
- npm

## Instalacao

```bash
npm install
```

## Desenvolvimento

```bash
npm run dev
```

Por padrao, o Nuxt inicia o ambiente local em `http://localhost:3000`.

## Build de producao

```bash
npm run build
```

O script de build atualiza o arquivo de versao antes de gerar a aplicacao.

## Preview local do build

```bash
npm run preview
```

## Start em producao

```bash
npm run start
```

O comando `start` executa a aplicacao na porta `3098`.

## Estrutura principal

```text
app/
  components/      Componentes reutilizaveis
  composables/     Regras de autenticacao, deposito e jogos
  middleware/      Protecao de rotas
  pages/           Paginas da aplicacao
public/            Imagens, manifest, service worker e assets publicos
assets/            Estilos globais
```

## Integração com a Velvet (2026-12-15)

O servidor chama `https://api.velvetspin.live` diretamente, sem chave de API.
Usa `https://velvetspin.fun` em Origin e a mesma origem com barra final em Referer.
Para alterar esses padrões, configure respectivamente `NUXT_VELVETSPIN_API_BASE`
e `NUXT_VELVETSPIN_SITE_ORIGIN` no servidor. As variáveis antigas
`VELVET_API_KEY` e `NUXT_PUBLIC_ROUTES_API_BASE` ficaram sem uso.

O login usa e-mail e senha. A sessão em cookie assinado HttpOnly guarda os
tokens para autenticação Bearer e renovação em `/auth/refresh`. Sessões da
ponte antiga exigem novo login quando recusadas. Perfil e saldo vêm de
`/user/profile` e `/bonus/balance`. O app recebe centavos e os sinais exigem
o saldo mínimo do jogo ou a liberação do e-mail confirmado pelo perfil.

O PIX é criado em `POST /balance/deposit` em reais. A consulta
`GET /balance/deposit/<tx_id>` considera Approved pago, Expired, Refused
e Removed falhas e os demais estados pendentes. Para abrir o jogo, o
servidor envia provedor e slug a `POST /game/init` e devolve a URL do iframe.

## Deploy com PM2

O projeto inclui `ecosystem.config.cjs` para executar o build gerado com PM2:

```bash
npm run build
pm2 start ecosystem.config.cjs
```
