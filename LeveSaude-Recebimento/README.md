# Recebimento - Leve Saude

Baixa, por **período**, os **XML TISS** dos **Demonstrativos de Pagamento** e das
**Análises de Conta** do portal **Leve Saúde** (Solus), para cada **prestador/acesso**.

Modelo **híbrido**: o **login é feito por um navegador** (Playwright), porque o portal
usa criptografia AES + **reCAPTCHA** no login, que não dá para reproduzir por HTTP puro.
Depois de logar, o robô captura a sessão (`idSessao` + cookie + `csrf_token`) e todo o
resto — listar e baixar — é **HTTP puro**. É **somente leitura**: baixa dados, não envia
nada.

> ⚠️ **Login não é 100% headless garantido.** O reCAPTCHA pode barrar o navegador
> headless (sem janela); nesse caso o robô **reabre uma janela** para logar. Por isso o
> Chromium do Playwright precisa estar instalado (passo 1).
>
> ⚠️ **A Análise de Conta é assíncrona.** O portal **enfileira** o XML da análise e o
> processa com um prazo variável — o robô fica **consultando até ficar pronto** e só
> então baixa. Para muitos pagamentos, isso pode demorar.

---

## Passo a passo (novo operador)

### 1. Pré-requisitos (instalar 1 vez na máquina)

- **Node.js 18+** — baixe em <https://nodejs.org> (versão LTS). Confira com `node -v`.
- Um terminal (PowerShell no Windows serve).

### 2. Instalar o projeto

Abra o terminal **dentro desta pasta** (`LeveSaude-Recebimento`) e rode:

```bash
npm install
npx playwright install chromium
```

O `npx playwright install chromium` baixa o navegador usado no login (só na 1ª vez).

### 3. Configurar seus acessos

Crie o arquivo de credenciais a partir do exemplo:

```bash
# Windows (PowerShell)
copy companies.local.example.json companies.local.json
# Mac/Linux
cp companies.local.example.json companies.local.json
```

Abra `companies.local.json` e preencha **um bloco por prestador/acesso** ao portal
Leve Saúde:

```json
[
  { "id": "core", "name": "CLINICA CORE LTDA", "usuario": "SEU_USUARIO", "senha": "SUA_SENHA" }
]
```

Campos:

| Campo     | O que é                                                                                          |
|-----------|---------------------------------------------------------------------------------------------------|
| `id`      | Opcional. Apelido curto do acesso (sem espaço/acento). Vira o nome da pasta de saída. Se omitido, é derivado do `usuario`/`name`. |
| `name`    | Nome do prestador (aparece nos logs e no menu). Se omitido, usa o `usuario`.                     |
| `usuario` | Login do portal Leve Saúde (obrigatório).                                                        |
| `senha`   | Senha do portal Leve Saúde (obrigatório).                                                        |

**Tem mais de um acesso?** Adicione mais blocos no array (`{...}, {...}`). O robô roda
todos, um de cada vez.

> 🔒 `companies.local.json` guarda senhas — é um arquivo **local e privado** (o Git
> ignora ele; nunca é enviado ao repositório). Não compartilhe.

### 4. Definir o período (opcional)

O portal filtra pela **data do pagamento**. Por padrão o robô pega os **últimos 30
dias**. Para escolher o período há 2 formas:

- **Na hora de rodar** (tem prioridade):
  ```bash
  npm run dev -- --inicio=01/06/2026 --fim=30/06/2026
  ```
- **Fixo no arquivo `.env`** (crie a partir do `.env.example` e descomente as linhas):
  ```
  PERIODO_INICIAL=01/06/2026
  PERIODO_FINAL=30/06/2026
  ```

Datas aceitam `DD/MM/AAAA` ou `AAAA-MM-DD`.

### 5. Rodar

```bash
npm run dev                                          # menu interativo (escolhe o prestador)
npm run dev -- --company=core                        # 1 prestador especifico (usa o id)
npm run dev -- --all                                 # todos os prestadores do companies.local.json
npm run dev -- --all --inicio=01/06/2026 --fim=30/06/2026
```

- Sem `--company`/`--all` e rodando num terminal interativo, o robô mostra um **menu**
  para escolher o prestador (ou `0` para todos).
- Em ambiente não-interativo (ex.: agendador/CI), sem esses argumentos ele roda
  **todos** os acessos automaticamente.

Para cada prestador, o robô faz login e baixa os pagamentos do período — o XML do
Demonstrativo de Pagamento e o XML da Análise de Conta de cada um.

---

## Onde ficam os arquivos gerados

```
downloads/
  {nome-do-prestador}/
    Leve Saúde/
      Demonstrativo de Pagamento/demonstrativoPgtoXml_{ppre}.xml       # 1 XML TISS por pagamento
      Demonstrativo de Analise/{ppre}_demonstrativo_<conta>_<n>_<i>.xml # VARIOS XML TISS (Analise de Conta, 1 por lote/conta)
```

Pasta **fixa por prestador + convênio** — não separa por período nem por pagamento:
rodar de novo só acrescenta mais arquivos na mesma pasta (fica tudo junto, fácil de
copiar). `{ppre}` é o número do pagamento no portal.

Os nomes do **Demonstrativo de Pagamento** mantêm o padrão do portal (já são únicos
por natureza). Os do **Demonstrativo de Analise** vêm com o `{ppre}` como prefixo
sempre — o nome original do portal pode se repetir entre pagamentos diferentes, e o
prefixo garante que um não sobrescreva o outro.

Se algum download falhar (ex.: instabilidade de rede que esgota as tentativas), o robô
**não para** — pula só aquele e continua. No fim, gera um **relatório** (reflete a
última execução):
```
downloads/relatorio-falhas.csv    # colunas: acesso;ppre;tipo;motivo
```
Use os `ppre` desse arquivo para conferir/baixar manualmente no portal. Se não houver
falhas, o arquivo não é criado.

Os nomes são **fixos** (sem timestamp): rodar de novo o mesmo período **sobrescreve**
os arquivos existentes — não duplica nada.

---

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `Arquivo de credenciais nao encontrado` | Você pulou o passo 3. Crie o `companies.local.json`. |
| `Acesso #N sem usuario/senha — ignorado` | Falta `usuario` ou `senha` nesse bloco do `companies.local.json`. Corrija e rode de novo. |
| `login via browser falhou` | Confira usuário/senha. Se o reCAPTCHA barrar o headless, rode com a janela visível: `set HEADLESS=false` (PowerShell: `$env:HEADLESS="false"`) antes do `npm run dev`, e faça o login na janela que abrir. |
| Login abre uma **janela** do navegador | Normal quando o reCAPTCHA não passa no modo headless — deixe a janela concluir o login (o robô segue sozinho depois). |
| Análise demora muito / `nao finalizou apos N tentativas` | A Análise de Conta é enfileirada no portal e pode demorar. O robô consulta até um limite; se estourar, rode de novo mais tarde (os já baixados não são refeitos). |
| `Acesso nao encontrado: <id>` | O `--company=<id>` não bate com nenhum `id` do `companies.local.json`. Confira o `id` cadastrado. |
| `0 pagamento(s) no periodo` | Confira as datas — o filtro é pela **data do pagamento**, não pela data de atendimento. |
| Alguns XML não foram baixados (`sem XML valido`) | O portal pode ter retornado uma página de erro em vez do XML para aquele `idPagamento` (sessão expirada, pagamento sem XML disponível, etc.). Rode de novo — os já baixados não são duplicados. |
| Robô fica esperando resposta no terminal | Sem `--company`/`--all`, o robô abre o **menu interativo** — escolha um número ou `0` (todos), ou cancele com uma entrada inválida (Enter vazio). |

---

## Para desenvolvedores

```bash
npm test          # suite completa (vitest)
npm run build     # typecheck + compila para dist/
```

Estrutura:

- `src/config/` — credenciais (`companies.ts`) e período (`periodos.ts`).
- `src/browser/LeveSession.ts` — login via Playwright (retorna `idSessao` + cookies + csrf).
- `src/services/HttpClient.ts` — cliente HTTP com cookie jar.
- `src/services/HtmlParser.ts` — parsing do HTML do portal (forms, tabela de pagamentos → `ppre`).
- `src/services/LeveClient.ts` — sessão (browser) + listagem + download dos XML (pagamento síncrono via ZIP; análise assíncrona via fila/poll + ZIP).
- `src/utils/menu.ts` — menu interativo de seleção de prestador.
- `src/index.ts` — orquestração (itera acessos → pagamentos → baixa os 2 XML).

Detalhes da engenharia reversa do portal em [`docs/PORTAL-LEVE.md`](docs/PORTAL-LEVE.md).
