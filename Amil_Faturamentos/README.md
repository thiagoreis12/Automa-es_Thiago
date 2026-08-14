# Amil_Faturamentos — Demonstrativo de Faturamento (Confirmada/Pendente/Cancelada)

Automação em Node.js + Playwright que faz login no portal credenciado da Amil
(`credenciado.amil.com.br`) e baixa, direto da tela **Faturamento** (`/contas-medicas`), o CSV
de cada protocolo de faturamento nos três status de entrega: **Confirmada**, **Pendente** e
**Cancelada**.

Diferente do bot `Amil-Automação` (que abre o SisAmil em outra aba para baixar Demonstrativo de
Conta Médica/Pagamento), este aqui **não abre o SisAmil** — fica só na tela de Faturamento do
próprio portal credenciado.

## Configuração

1. Copie `.env.example` para `.env` e preencha:
   - `AMIL_USERNAME` / `AMIL_PASSWORD` — login da Amil.
   - `DATA_INICIAL` / `DATA_FINAL` (formato `DD/MM/AAAA`) — período total a varrer. O portal só
     aceita no máximo 31 dias por consulta; a automação já divide esse período em blocos de um
     mês corrido automaticamente.
   - `CLINICA` (opcional, padrão `Fibroendoscopia`) — nome usado na pasta de destino.
   - `WINDOW_MODE` — `headless` (padrão, tenta sem janela), `minimized` ou `visible` (debug).
2. `npm install` (o `postinstall` já baixa o Chromium do Playwright).

## Uso

```bash
npm start        # produção: headless com fallback automático (headless -> minimized -> visible)
npm run dev       # janela do Chrome visível, para acompanhar/depurar
```

Rode de novo a qualquer momento: cada protocolo já baixado é identificado pelo próprio número no
nome do arquivo, então a automação pula o que já existe e baixa só o que falta (idempotente,
seguro para interromper e retomar).

## Estrutura de pastas

```
config/config.js              Parâmetros: período, clínica, timeouts, caminhos
src/auth/login.js              Login + aceitar cookies + fechar tour de apresentação
src/core/browserSession.js     Lançamento do Chrome com fallback headless -> minimized -> visible
src/core/dateUtils.js          Divide o período total em blocos de até 31 dias (mês corrido)
src/core/downloadUtils.js      Espera e salva o download (ou popup) disparado pelo botão CSV
src/flows/faturamento.js       Fluxo completo: filtro por protocolo, data personalizada, status,
                                pesquisar, loop de "Visualizar detalhes" -> baixar CSV -> Voltar
src/index.js                   Ponto de entrada: login -> abre Faturamento -> percorre
                                {mês} x {Confirmada, Pendente, Cancelada}
```

Downloads ficam organizados por clínica, convênio e status:

```
downloads/
  Fibroendoscopia/
    Amil/
      Confirmada/5537357078_12-2025.csv
      Pendente/...
      Cancelada/5537330505_12-2025.csv
```

## Observações técnicas

- **Nunca use `page.waitForLoadState('networkidle')` neste portal.** Foi o maior gargalo
  encontrado ao vivo: o Angular do Amil tem chamadas de fundo (telemetria/polling) que nunca
  deixam a rede ficar "idle" de verdade, então todo `waitForLoadState('networkidle')` travava
  até estourar o timeout de navegação (90s) antes de seguir — cada protocolo levava
  1,5–3 min. Trocado por esperas de um elemento concreto que só aparece quando a ação
  realmente terminou (ex.: `.contador-consulta` após Pesquisar, os botões de download após
  abrir um protocolo). Resultado: login caiu de ~96s para ~10s, e uma verificação completa
  (login + 3 status) caiu de dezenas de minutos para ~50s quando não há nada novo a baixar.
- **Sessão expira depois de ~2h de atividade contínua** — confirmado ao vivo num histórico
  grande (8 meses): o portal derrubou a sessão bem no meio da varredura. `src/index.js` já
  relayoga e retoma automaticamente (até 3 tentativas) — como cada arquivo já baixado é
  identificado pelo nome (`{protocolo}_*.csv`), retomar não rebaixa nada, só reconfirma.
- **Login lento (~1,5 min) era o padrão ANTES da otimização acima; agora fica em torno de
  10-15s** em circunstâncias normais — mesma causa raiz do `networkidle`.
- **O WAF às vezes bloqueia headless/minimized, às vezes não** — em runs diferentes o mesmo
  login funcionou em headless de primeira e, em outra vez, deu "Acesso Negado" nos dois e caiu
  pra visível. Parece intermitente (rede/sessão), não uma regra fixa. O fallback automático
  (`headless -> minimized -> visible`) cobre os dois casos sem precisar mexer em nada.
- **Cada protocolo é processado um de cada vez**: entra em "Visualizar detalhes", baixa o CSV,
  clica "Voltar" e reaplica o filtro do zero antes do próximo. Isso é mais lento do que reusar a
  listagem em memória, mas é a forma mais confiável — o "Voltar" (`routerlink="/contas-medicas"`)
  recarrega o componente Angular e não há garantia de que o filtro anterior fique preservado.
- **A tela de detalhes tem dois botões de download idênticos** (`class="download"`): o primeiro
  é PDF, o segundo é CSV — identificados pelo texto vizinho ("PDF"/"CSV"), não pela ordem fixa,
  para o caso do portal reordenar os botões no futuro.
- **Não existe opção de XML nesta tela** (confirmado por inspeção direta do HTML de detalhes —
  só PDF e CSV) — diferente do pedido original do usuário de preferir XML quando disponível.
  Se a Amil adicionar XML no futuro, ajustar `localizarBotaoCsv` em `src/flows/faturamento.js`.
- **Idempotência por nome de arquivo**: antes de abrir um protocolo, a automação verifica se já
  existe um arquivo `{protocolo}_*.csv` na pasta de destino daquele status e pula se sim — mesmo
  padrão usado nos demais bots deste workspace.
