# Unimed Nacional SAW — Demonstrativos de Retorno

Automação headless (Playwright) para baixar XMLs de **Demonstrativos de Retorno** no portal SAW Trixti (Unimed Nacional): **Retorno de Pagamento** e **Retorno da Análise**.

Portal: https://saw.trixti.com.br/saw/Logar.do?method=abrirSAW

## Pastas de saída

```
Arquivos_Dowloads_Clínicas/
  Clínica Ortopedica Santa Anna/
    Unimed nacional/
      Demonstrativo de Conta/     ← Retorno da Análise
      Demonstrativo de Pagamento/ ← Retorno de Pagamento
```

## Particularidades do portal (importantes)

1. **Sessão única** — o login não pode ficar aberto em mais de uma máquina/navegador. Quem entra por último derruba o outro (aviso “Eu entendi” / LGPD).
2. **Não inspecionar** — abrir DevTools / Inspecionar na sessão logada costuma derrubar a página. Para descobrir seletores, use o robô (dump HTML / Playwright), sem Inspecionar no browser logado.
3. **Lista completa** — em **Demonstrativos de Retorno** o portal traz **todos** os XMLs (análise + pagamento). O robô pagina até o fim (`Próxima` / numeração) e baixa os dois tipos.

## Setup

1. `npm install`
2. Copie `companies.local.example.json` → `companies.local.json` e preencha login/senha
3. (Opcional) copie `.env.example` → `.env`

## Rodar

```bash
# headless (padrão)
$env:HEADLESS='true'; $env:NODE_ENV='production'; $env:CLINICA='Clínica Ortopedica Santa Anna'; $env:CLINICA_PASTA='Clínica Ortopedica Santa Anna'; $env:FORCE_REDOWNLOAD='true'
npx tsx src/index.ts --company=santa-anna
```

## Fluxo

1. Login (`#login`, `#password`, `#submitForm`)
2. Fechar “Eu entendi” (sessão única) e “Fechar” (comunicados)
3. Abrir Demonstrativos de Retorno (URL direta)
4. Coletar todas as páginas da lista (análise + pagamento)
5. Baixar cada XML pela seta verde (`Download XML de Demonstrativo`)
