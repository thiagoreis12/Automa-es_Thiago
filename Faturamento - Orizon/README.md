# Faturamento - Orizon

Baixa, por **período**, todos os **lotes exportados** do portal Orizon Fature e as
**guias** de cada um, gerando **Excel por operadora + os XMLs de cada guia**.

O robô lê os dados pelas APIs REST do portal (modelo HTTP). Ele só abre o navegador
para fazer o login (automático, sem janela) e pegar o cookie que a API exige — todo o
resto é HTTP puro. É **somente leitura**: baixa dados, não envia nada.

> Detalhes técnicos do portal/endpoints: [`docs/PORTAL-ORIZON.md`](docs/PORTAL-ORIZON.md).

---

## Passo a passo (novo operador)

### 1. Pré-requisitos (instalar 1 vez na máquina)

- **Node.js 18+** — baixe em <https://nodejs.org> (versão LTS). Confira com `node -v`.
- Um terminal (PowerShell no Windows serve).

### 2. Instalar o projeto

Abra o terminal **dentro desta pasta** (`Faturamento - Orizon`) e rode:

```bash
npm install
npx playwright install chromium
```

- `npm install` baixa as dependências.
- `npx playwright install chromium` baixa o navegador que o login usa (só na 1ª vez).

### 3. Configurar seus acessos (o passo mais importante)

Crie o arquivo de credenciais a partir do exemplo:

```bash
# Windows (PowerShell)
copy companies.local.example.json companies.local.json
# Mac/Linux
cp companies.local.example.json companies.local.json
```

Abra `companies.local.json` e preencha **um bloco por acesso Orizon** que você tem.
Cada acesso Orizon vira um bloco no array:

```json
[
  {
    "id": "clinica-centro",
    "usuario": "SEU_USUARIO_ORIZON",
    "senha": "SUA_SENHA_ORIZON",
    "loginUrl": "https://sso-fature.orizon.com.br/auth/realms/orizon-dativa/protocol/openid-connect/auth?client_id=fature_client&response_type=code&scope=openid&redirect_uri=https://sso-auth-codeflow-fature-apicast-production.api.ocppr.orizon.com.br/sso/token?user_key=SEU_USER_KEY"
  }
]
```

Campos:

| Campo      | O que é                                                                 |
|------------|-------------------------------------------------------------------------|
| `id`       | Um apelido livre pra esse acesso (sem espaço/acento). Vira o nome da pasta de saída e do arquivo de sessão. Ex.: `clinica-centro`. |
| `usuario`  | Seu login do portal Orizon.                                             |
| `senha`    | Sua senha do portal Orizon.                                             |
| `loginUrl` | A URL de login SSO do **seu** acesso. É igual à do exemplo, **trocando só o `user_key` no final** (veja abaixo como achar o seu). |

**Tem mais de um acesso?** Adicione mais blocos no array (`{...}, {...}`). O robô roda
todos, um de cada vez. Se tiver só um, pode deixar um único bloco.

> ⚠️ Cada acesso tem o **seu próprio** `user_key`. Não copie o do colega — a saída sairia
> com os dados errados. Se a `loginUrl` ficar com o texto `SEU_USER_KEY`, o robô avisa e
> não consegue logar.

#### Como achar o seu `user_key` (fica dentro do `loginUrl`)

O `user_key` é um código longo (ex.: `32efd36b405a07b8c0e6c6cb9c582047`) que identifica o
seu acesso. Para descobrir o seu:

1. Abra o **Chrome**, entre no portal Orizon Fature e faça login normalmente.
2. Pressione **F12** (abre as Ferramentas do Desenvolvedor) e vá na aba **Network** (Rede).
3. Navegue no portal (ex.: abra a **Lista de Lotes**). Vão aparecer várias requisições.
4. Clique em qualquer requisição para `...api.ocppr.orizon.com.br` e olhe os **Headers**.
   Procure o campo **`user_Key`** — esse valor é o seu `user_key`.
5. Cole esse valor no lugar de `SEU_USER_KEY` no final da `loginUrl`.

Se não conseguir achar, **peça o `user_key` (ou a URL de login SSO completa) ao
administrador/TI da Orizon** do seu acesso.

> 🔒 `companies.local.json` guarda senha e `user_key` — é um arquivo **local e privado**
> (o Git ignora ele; nunca é enviado ao repositório). Não compartilhe.

### 4. Definir o período (opcional)

Por padrão o robô pega os **últimos 30 dias**. Para escolher o período há 2 formas:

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
npm run dev                                         # usa o período do .env (ou últimos 30 dias)
npm run dev -- --inicio=01/06/2026 --fim=30/06/2026 # define o período na hora
```

O robô loga sozinho (headless — nada aparece na tela), lista os lotes exportados do
período e gera a saída. A **primeira** execução de um acesso pode abrir uma janela do
navegador por alguns segundos para logar (a Orizon barra login sem janela); depois disso
ele reaproveita a sessão e roda sem abrir nada.

---

## Onde ficam os arquivos gerados

```
downloads/{inicio}_a_{fim}/
  {id-do-acesso}/
    {OPERADORA}/
      guias_{OPERADORA}.xlsx                             # 1 planilha por operadora (1 linha por guia)
      XML/{numeroLote}/guia_{numeroGuiaPrestador}.xml    # o XML TISS de cada guia
```

Os nomes são **fixos**: rodar de novo o mesmo período **sobrescreve** os arquivos (não
duplica).

---

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `Arquivo de credenciais nao encontrado` | Você pulou o passo 3. Crie o `companies.local.json`. |
| Aviso `loginUrl esta com PLACEHOLDER (SEU_USER_KEY)` | Você não trocou o `user_key` na `loginUrl`. Veja o passo 3. |
| `Login falhou (caiu no site publico...)` | Confira usuário/senha e a `loginUrl`. Rode com o navegador visível para ver o que acontece: `HEADLESS=false npm run dev` (no Windows/PowerShell: `$env:HEADLESS="false"; npm run dev`). Um print do erro fica em `screenshots/orizon-login-fail.png`. |
| Aparece **CAPTCHA** ou pede **código/MFA** no login | O robô não resolve isso. Faça o login manualmente uma vez no Chrome e avise o responsável técnico. |
| `Nenhum lote exportado no periodo` | Confira as datas (às vezes é só a data errada). Só conta lote com status **Exportado**. |
| Alguns lotes deram erro e foram pulados | É a API da Orizon oscilando (o robô já tenta de novo sozinho). Rode de novo depois; os já baixados são sobrescritos, sem duplicar. |

---

## Para desenvolvedores

```bash
node node_modules/typescript/bin/tsc --noEmit    # checagem de tipos
node node_modules/vitest/vitest.mjs run          # testes
```

Estrutura: `src/browser/OrizonSession.ts` (login headless + captura das chaves),
`src/services/OrizonApi.ts` (endpoints REST paginados), `src/services/XlsxExporter.ts`
(Excel), `src/utils/xmlGuia.ts` (descompacta o `Xml_Guia` base64+zlib),
`src/config/` (credenciais + período), `src/index.ts` (orquestra tudo).
