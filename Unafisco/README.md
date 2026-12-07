# Unafisco — Demonstrativo de Pagamento + Análise de Contas

> **Modo API (padrão desde 2026-11-04):** baixa só XML, os dois demonstrativos — Pagamento (`MM-AAAA_demonstrativo_pagamento.xml`) e Análise de Conta (`MM-AAAA_fatura<cod>_protocolo<prot>_analise_conta.xml`) — pelas rotas internas do portal Fácil Informática, mesmo formato da Real Grandeza (ver `../RealGrandeza/README.md`). O XML de Análise de Conta tem as guias (o antigo aviso "sem guias" não vale mais). Faturas com protocolo 0 são puladas (o portal só devolve erro). `USAR_API=false` no `.env` volta ao fluxo antigo por telas.

Automação para o **Portal Unafisco** ("Portal do Beneficiário e Prestador",
SINDIFISCO Nacional / Unafisco Saúde — GuiasTISS, Fácil Informática WebPlan).

Portal: https://novowebplanunafisco.facilinformatica.com.br/GuiasTISS/

Esse robô é um de **três "irmãos" idênticos** que rodam no mesmo tipo de portal
(Fácil Informática WebPlan), cada um em sua própria pasta com seu próprio login —
veja também `../Assefaz` e `../RealGrandeza`. O script principal
(`baixarDemonstrativo.js`) é **o mesmo arquivo, byte a byte**, nos três; só o
`config.js` muda (usuário, senha, URL e tipo de acesso). Se for corrigir um bug ou
ajustar um seletor, replique a mudança nos três.

Tenta rodar **headless** (invisível) por padrão; se o portal bloquear o modo
invisível, cai automaticamente para uma **janela real do Chrome minimizada** (fora
da área visível da tela).

## ⚠️ Sobre a conta Unafisco: sem faturamento até agora

Confirmado por investigação direta no portal (2026-08-10): a conta configurada
**nunca teve nenhum faturamento processado**, em nenhuma das três telas
relacionadas a isso:

- Demonstrativo de Pagamento — testado de 08/2025 a 08/2026, todos os meses vazios
  (mensagem do portal: "Não existem pagamentos para o período...")
- Relatório de Faturas (Análise de Contas) — testado com range de 01/2023 a
  08/2026 inteiro: "Nenhuma fatura encontrada."
- Envio de XML (Lote Xml) — "Nenhum registro encontrado" (nenhum lote XML jamais
  enviado por essa tela)

Isso **não é falha do robô nem do login** — a conta autentica normalmente (aparece
"FIBROENDOSCOPIA LIMITADA", badges "Hospital"/"Prestador"), só não tem histórico de
faturamento. O robô continua pronto e vai buscar dado normalmente assim que esse
convênio começar a ter faturamento nesse portal — até lá, cada execução só confirma
"vazio" e termina sem erro.

Repare no menu "Faturamento dos Atendimentos", que existe só nesse portal: é uma
tela pra **solicitar** que a operadora gere um faturamento pra um período de
atendimentos (não é uma tela de download) — o robô não mexe nela por ser uma ação
de escrita/solicitação, fora do escopo de "só baixar arquivos".

## O que baixa (quando houver dado)

1. **Demonstrativo de Pagamento** — um XML por competência (mês/ano), via
   Relatórios > Demonstrativo de Pagamento.
2. **Demonstrativo de Análise de Contas** — um XML por fatura, via Menu > Faturas >
   Relatório de Faturas (filtra o período inteiro de uma vez).

### Sobre o Demonstrativo de Análise de Contas: sem Guias

Confirmado nos robôs irmãos (Assefaz/Real Grandeza, mesma plataforma): o XML desse
relatório não contém detalhamento por Guia, só um cabeçalho/resumo — limitação do
portal, não do robô. O robô cria um `AVISO_SEM_GUIAS.txt` na pasta de saída desse
tipo assim que processar (mesmo sem fatura nenhuma, o aviso já é criado).

## Configuração

```bat
copy .env.example .env
```

O `.env` já vem preenchido com login/senha e o período `12/2025` a `07/2026`.
Repare que o **tipo de acesso** aqui é `{ texto: 'Clínica' }` (não por valor
numérico) — o `<select>` desse portal tem `value="22"` repetido tanto pra "Clínica"
quanto pra "Hospital", então selecionar por texto evita ambiguidade.

## Como rodar

```bat
npm install
rodar_headless.bat
```

Ou direto: `npm start`

## Fluxo automatizado

1. Login (Tipo de acesso = **Clínica**, usuário, senha, botão "Entrar")
2. Fecha o modal de sucesso ("Ignorar")
3. **Demonstrativo de Pagamento**: Relatórios → Demonstrativo de Pagamento; pra cada
   competência configurada, preenche o mês e busca
4. **Demonstrativo de Análise de Contas**: Menu (ícone grid) → Faturas → Relatório
   de Faturas; preenche Competência Inicial/Final com o período inteiro

Se não houver demonstrativo/fatura pra um período, o robô só registra e segue —
não é erro (e, nesse convênio até agora, é sempre o caso).

## Saída

```
downloads/
  Fibroendoscopia/
    Unafisco/
      Demonstrativo de Pagamento/          (vazia até ter dado)
      Demonstrativo de Análise de Contas/
        AVISO_SEM_GUIAS.txt
```

Logs em `log_unafisco.txt`.

## Se der erro

Roda invisível (ou minimizado), então se algo no portal mudar, o robô salva
automaticamente um **HTML + screenshot** da tela no momento da falha (ou de
resultado vazio) em `debug/`. Manda esse arquivo (ou o texto do erro no log) que a
gente ajusta o seletor junto.

## Teste ao vivo (2026-08-10)

Rodado contra o portal real, login confirmado, navegação confirmada em Relatórios e
Faturas — zero arquivos porque a conta não tem faturamento (ver aviso acima), não
por falha do robô.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema, e **adm-zip** pra extrair os XML
do zip do Demonstrativo de Análise de Contas (quando houver).
