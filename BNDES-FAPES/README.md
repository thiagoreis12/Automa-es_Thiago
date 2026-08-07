# BNDES-FAPES / ASSEFAZ — Conecta Saúde

Automação para o **Portal Conecta Saúde** (Benner), cobrindo as duas operadoras
credenciadas nesse login: **FAPES** (Fundação de Assistência e Previdência Social do
BNDES — é a mesma entidade que "BNDES") e **ASSEFAZ**.

Portal: https://portalconectasaude.com.br/

Roda **headless** (invisível) por padrão. Usa o mesmo disfarce das outras
automações da família: `navigator.webdriver` mascarado via API do HTML5 +
`--disable-blink-features=AutomationControlled`.

## ⚠️ Login inicial (uma vez só) — verificação em duas etapas

Esse portal pede um **código de verificação por e-mail** no login. Como isso não dá
pra automatizar sozinho (o código vem no seu e-mail), o fluxo é:

1. Rode `rodar_login.bat` — abre uma janela minimizada e loga com as credenciais do
   `.env`.
2. Se pedir verificação, ele clica automaticamente em "Receber código por e-mail" e
   fica esperando você criar o arquivo `codigo.txt` (nesta pasta) com o código
   recebido.
3. Depois de validar o código, ele salva a sessão numa pasta `perfil-navegador/`
   (perfil de navegador persistente — cookies + localStorage).

**A partir daí**, o robô principal (`rodar_headless.bat`) reaproveita esse perfil
salvo e normalmente **não pede código de novo** (o portal "lembra" o dispositivo).
Só rode `rodar_login.bat` de novo se a sessão expirar (o robô avisa com um erro
claro se isso acontecer).

## O que baixa

Para cada operadora (**FAPES** e **ASSEFAZ**):

1. **Demonstrativo de Pagamento** (XML) — por competência (mês/ano)
2. **Demonstrativo de Contas / Lotes** (XML) — por janela de datas (padrão 60 dias),
   só dos lotes que já têm demonstrativo disponível (lotes ainda "Enviado"/"Aberto"
   sem processamento são pulados automaticamente, sem erro)

## Configuração

O `.env` já vem preenchido com o login e um período padrão. Ajuste se quiser:

| Variável | Descrição |
|---|---|
| `CONECTASAUDE_COMPETENCIA_INICIAL` / `_FINAL` | Competências do Demonstrativo de Pagamento (MM/YYYY) |
| `CONECTASAUDE_DATA_INICIAL` / `_FINAL` | Período do Demonstrativo de Contas/Lotes (DD/MM/YYYY) — final vazio = hoje |
| `CONECTASAUDE_JANELA_DIAS_LOTES` | Tamanho de cada busca de lotes, em dias (padrão 60) |
| `CONECTASAUDE_PASTA_SAIDA` | Pasta de saída (default `./downloads`) |
| `CONECTASAUDE_HEADLESS` | `true` (padrão) |

## Como rodar

```bat
npm install
rodar_login.bat        REM só na primeira vez (ou se a sessao expirar)
rodar_headless.bat      REM roda a automação
```

## Fluxo automatizado

**Demonstrativo de Pagamento** — `/Demonstrativos/Pagamento/Demonstrativos`:
1. Seleciona a operadora (select2)
2. Aba "Por Competência" → preenche mês/ano
3. Clica em "Baixar XML"
4. Repete pra cada competência configurada, depois troca de operadora

**Demonstrativo de Contas / Lotes** — `/Pagamentos/PesquisaLote/Index`:
1. Abre o filtro ("Filtrar"), escolhe a operadora e o período (De/Até)
2. Clica em "Pesquisar"
3. Para cada lote encontrado: marca o checkbox (desmarca o anterior — só um por
   vez), abre o dropdown **"Gerar Demonstrativo"** → clica em **"XML"**
4. Se o lote ainda não tiver demonstrativo disponível (não processado/pago), pula
   sem erro
5. Repete pra próxima janela de datas, depois troca de operadora

## Saída

```
downloads/
  Fibroendoscopia/
    FAPES/
      Demonstrativo de Pagamento/11-2025_<nome-original>.xml
      Demonstrativo de Conta/<numero-lote>_<nome-original>.xml
    ASSEFAZ/
      Demonstrativo de Pagamento/...
      Demonstrativo de Conta/...
```

Pasta fixa por clínica/operadora/tipo — mesmo padrão usado nos outros robôs dessa
clínica (Petrobras, Assefaz, Caberj).

Arquivos já baixados (mesmo prefixo) são pulados se rodar de novo.

Logs em `log_conectasaude.txt`.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **HTML + screenshot** da
tela no momento da falha em `debug/`. Manda esse arquivo (ou o texto do erro no
`log_conectasaude.txt`) que a gente ajusta o seletor junto.

Pontos sensíveis descobertos durante o desenvolvimento (documentados no código):
- O botão "Pesquisar"/"Baixar XML" precisa de clique via JavaScript direto — clique
  nativo do Puppeteer nem sempre disparava o binding do Angular/Knockout.
- O botão "XML" do lote fica dentro de um dropdown ("Gerar Demonstrativo") que
  precisa ser aberto primeiro.
- Só existe demonstrativo pra lotes já processados pela operadora — lotes recentes
  ("Enviado à operadora"/"Aberto") são pulados até serem processados.

## Segurança

`perfil-navegador/`, `.env` e `codigo.txt` contêm dados sensíveis (sessão logada e
credenciais) — não estão no git (`.gitignore`) e não devem ser compartilhados.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
