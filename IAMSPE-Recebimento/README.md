# Recebimento IAMSPE — Movimento Recebido

Automação para o **Portal Prestador IAMSPE** (Faturamento > Movimento Recebido).

Portal: https://portal-prestador.iamspe.sp.gov.br/faturamento

Roda **sempre headless** (invisível — sem abrir janela do Chrome na tela), usando o
mesmo disfarce das outras automações da família: `navigator.webdriver` mascarado via
`Object.defineProperty` (API do HTML5) + flag `--disable-blink-features=AutomationControlled`,
pra o portal não perceber que é automação.

## O que baixa

Para cada período (janela de até 2 meses, dentro do intervalo total configurado),
abre o filtro de data customizado, seleciona o intervalo no calendário, aplica e
baixa **todos** os anexos ("Baixar Anexo") daquele período.

## Configuração

```bat
copy .env.example .env
```

Edite o `.env`:

| Variável | Descrição |
|----------|-----------|
| `IAMSPE_USUARIO` | Login do portal |
| `IAMSPE_SENHA` | Senha |
| `IAMSPE_DATE_INITIAL` | Início do intervalo total (DD/MM/YYYY) |
| `IAMSPE_DATE_FINAL` | Fim do intervalo total (DD/MM/YYYY) — vazio = hoje |
| `IAMSPE_CHUNK_MESES` | Tamanho de cada busca, em meses (**1 ou 2** — o calendário do portal só mostra 2 meses por vez) |
| `IAMSPE_PASTA_SAIDA` | Pasta de destino dos anexos (default: `./downloads`) |
| `IAMSPE_HEADLESS` | `true` (sempre recomendado) |

O `.env` já vem preenchido com o login `DMGOSASCO` — só ajuste as datas antes de rodar.

## Como rodar

```bat
npm install
rodar_headless.bat
```

Ou direto:

```bat
npm start
```

## Fluxo automatizado

1. Login (`#usuario`, `#senha`, botão "Entrar")
2. Clica no card **Faturamento** (se ainda não estiver na seção)
3. Abre **Movimento Recebido**
4. Para cada período:
   - **Filtrar periodo** → **Customizado**
   - Navega o calendário (`‹`/`›`) até o mês inicial
   - Seleciona dia inicial e dia final
   - **Aplicar**
   - Baixa todos os anexos (ícone `fa-download` "Baixar Anexo")
   - Clica no **X** pra limpar o período e segue pro próximo

## Saída

```
downloads/
  2025-01-01_a_2025-02-28_01_nomedoarquivo.pdf
  2025-01-01_a_2025-02-28_02_nomedoarquivo.pdf
  2025-03-01_a_2025-04-30_01_nomedoarquivo.pdf
```

Arquivos já baixados (mesmo prefixo período+índice) são pulados se você rodar de novo —
dá pra interromper e retomar sem baixar tudo de novo.

Logs em `log_iamspe.txt`.

## Se der erro

O robô roda invisível, então se algo no portal mudou (um seletor, um texto de botão),
ele salva automaticamente um **HTML + screenshot** da tela no momento da falha em
`debug/`. Me manda o arquivo (ou o texto do erro no `log_iamspe.txt`) que a gente ajusta
o seletor junto.

Pontos mais sensíveis a mudanças no portal (dependem de estrutura do calendário
ngx-bootstrap, que eu não vi ao vivo — construí com base no HTML que você me passou):

- Navegação do calendário (setas `‹`/`›`) e seleção do dia certo em cada painel de mês
- Ícone "X" de limpar o período (pego o primeiro visível na tela)

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
