# São Francisco Vida — Demonstrativo de Pagamento e Demonstrativo de Análise

Automação para o **Portal São Francisco Vida (TISS)**.

Portal: https://portal.sfvida.com.br/index.jsp

Roda **headless** (invisível) por padrão; se o portal bloquear, cai automaticamente
para uma **janela real minimizada** (fora da área visível). Usa o mesmo disfarce das
outras automações da família.

**Observação sobre este portal**: nos testes ao vivo, o login headless falhou nas duas
vezes (timeout de navegação/protocolo — o portal monta vários frames/iframes aninhados
e parece ser mais lento de estabilizar em modo invisível), sempre caindo pro fallback
minimizado com sucesso. Isso adiciona ~1-3min de espera antes do fallback em cada
execução — normal, não é bug.

## O que baixa

Para o período configurado (considera só Mês/Ano, não o dia):

1. **Demonstrativo de Pagamento** — um XML por protocolo dentro de cada lote.
2. **Demonstrativo de Análise** — um XML por protocolo.

O portal sempre entrega os arquivos zipados; o robô **extrai o XML de dentro do zip e
descarta o zip** (pedido explícito do usuário — só fica o XML na pasta final).

## Configuração

`.env` traz login/senha e `SFVIDA_MES_INICIAL`/`SFVIDA_MES_FINAL` (MM/AAAA). Só o
mês/ano é considerado pelo filtro do portal — o robô consulta o período inteiro de uma
vez (não precisa looping mês a mês).

## Como rodar

```bat
npm install
rodar_headless.bat
```

## Fluxo automatizado

O portal é montado com um frameset clássico bem aninhado — vale entender a estrutura
pra mexer no código depois:

```
index.jsp
  └─ index_pls.jsp
       └─ montaTelaLogin.action   (formulário de login, só existe ANTES de logar)
... depois de logado:
  ├─ pls_menuEsquerdo.jsp         (menu lateral, frame "menuLateral")
  └─ paginaPrincipal              (nome do frame — conteúdo principal, URL muda)
```
Modais (o popup de download do Demonstrativo de Pagamento) são injetados como
`#divPadrao` no frame de nível mais alto (`index.jsp`), com um
`<iframe name="frameModal">` dentro apontando pra tela real.

1. **Login**: seleciona `#tipoUsuario` = "Prestador" (`P`), preenche `#nmUsuario` /
   `#dsSenha`, clica `#btn_entrar` — tudo dentro do frame `montaTelaLogin.action`.
2. Clica em Contas médicas → Demonstrativo de retorno (`#subItem_3_4` no frame do
   menu) — carrega a tela de Demonstrativo de Pagamento.
3. **Demonstrativo de Pagamento**: os campos `#dtInicio`/`#dtFinal` são inputs de
   texto comuns com um datepicker decorativo — o robô **preenche direto via JS**, sem
   abrir o calendário (confirmado: o campo só considera Mês/Ano, o dia é ignorado —
   `title="Só é considerado o Mês e Ano para a consulta"`). Clica Consultar. Para cada
   lote da lista, clica no ícone "Download XML retorno" → abre um modal com a aba
   "Individual" listando um ou mais protocolos do lote, cada um com seu link
   "Download" próprio (baixa um .zip com 1 XML). Depois de baixar todos os protocolos
   do lote, fecha o modal (`#fechar`, que vive no frame `index.jsp`, não no frame do
   modal) e passa pro próximo lote.
4. **Demonstrativo de Análise**: clica em `#demons_analise` (dropdown "Consultas" já
   carregado na mesma tela). Mesma lógica de data. Essa tela tem um jeito mais
   eficiente de baixar tudo de uma vez: marca os checkboxes dos protocolos ainda não
   baixados (idempotência — não usa necessariamente "selecionar todos", só marca o que
   falta) e clica "Baixar Selecionados", que baixa **um único .zip com todos os XMLs
   selecionados**.

## Saída

```
downloads/
  Fibroendoscopia/
    São Francisco Vida/
      Demonstrativo de Pagamento/07-2026_prot249925.xml
      Demonstrativo de Análise de Contas/07-2026_prot249925.xml
```

Nome do arquivo = `{Mês}-{Ano}_prot{Protocolo}.xml` (mês/ano vêm da coluna
"Competência"/"Mês comp" da linha). Arquivos já baixados (mesmo nome) são pulados se
rodar de novo — idempotente.

Logs em `log_sfvida.txt`.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **screenshot** da tela no
momento da falha em `debug/`. Manda esse arquivo (ou o texto do erro no
`log_sfvida.txt`) que a gente ajusta o seletor junto.

## Dependências

```bat
npm install
```

Usa **Puppeteer** (Chrome do sistema) + **adm-zip** (extrai os XMLs de dentro dos
arquivos .zip que o portal entrega).

## Teste ao vivo (2026-08-14)

Rodado contra o portal real com as credenciais de produção, período 07/2026 (a pedido
do usuário, "por hora só julho"). Primeira execução: login headless falhou (timeout),
fallback minimizado funcionou — baixou os 8 arquivos esperados (4 lotes de Pagamento +
4 protocolos de Análise, todos os mesmos 4 protocolos aparecem nas duas telas) sem
nenhuma falha, todos os XMLs conferidos com conteúdo real. Re-execução confirmada
idempotente (pulou os 8 arquivos, `Baixar Selecionados` nem chegou a ser clicado por
já estar tudo baixado).
